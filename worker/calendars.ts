import { DAY_MINUTES, MINUTE_MS } from "tinh-toan/time.ts";
import { CALENDAR_DAYS_AHEAD } from "#shared/calendar-window.ts";
import type { BusyTime, CalendarSource } from "#shared/snapshot.ts";
import {
  type BusyStretch,
  type CalendarRead,
  type StoredCalendar,
  listCalendars,
  recordCalendar,
} from "#worker/calendar-store.ts";
import type { Config } from "#worker/config.ts";
import { logFailure, requestAccessToken, statusAfter } from "#worker/google-access.ts";
import { toConnection } from "#worker/health-connection.ts";

const FREE_BUSY_URL = "https://www.googleapis.com/calendar/v3/freeBusy";
const DAY_MS = DAY_MINUTES * MINUTE_MS;
const DAYS_BACK = 35;
const TIMEOUT_MS = 4000;

type FreeBusyCalendar = {
  readonly errors?: readonly unknown[];
  readonly busy?: readonly { readonly start: string; readonly end: string }[];
};
type FreeBusy = { readonly calendars?: Readonly<Record<string, FreeBusyCalendar>> };

export type CalendarReading = {
  readonly calendars: readonly CalendarSource[];
  readonly busyTimes: readonly BusyTime[];
};

class CalendarError extends Error {
  constructor(kind: string) {
    super(kind);
    this.name = `CalendarError ${kind}`;
  }
}

async function withDeadline<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const expired = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    const error = new CalendarError("timeout");
    controller.abort(error);
    expired.reject(error);
  }, ms);
  try {
    return await Promise.race([run(controller.signal), expired.promise]);
  } finally {
    clearTimeout(timer);
  }
}

const isUnknown = ({ errors = [], busy }: FreeBusyCalendar): boolean => errors.length > 0 || !busy;

/** The key of each answer can be the account's email, so only the values are looked at. */
function toStretches({ calendars = {} }: FreeBusy): BusyStretch[] {
  const answers = Object.values(calendars);
  if (answers.length === 0 || answers.some(isUnknown)) throw new CalendarError("unreadable");
  const stretches = answers.flatMap(({ busy = [] }) =>
    busy.map(({ start, end }): BusyStretch => [Date.parse(start), Date.parse(end)]),
  );
  if (stretches.flat().some(Number.isNaN)) throw new CalendarError("invalid-time");
  return stretches;
}

async function queryBusy(accessToken: string, now: number, signal: AbortSignal) {
  const response = await fetch(FREE_BUSY_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      timeMin: new Date(now - DAYS_BACK * DAY_MS).toISOString(),
      timeMax: new Date(now + CALENDAR_DAYS_AHEAD * DAY_MS).toISOString(),
      items: [{ id: "primary" }],
    }),
    signal,
  });
  if (!response.ok) throw new CalendarError(String(response.status));
  return toStretches((await response.json()) as FreeBusy);
}

async function refresh(config: Config, stored: StoredCalendar, now: number): Promise<CalendarRead> {
  const owner = { userId: stored.userId, purpose: stored.id };
  try {
    const busyTimes = await withDeadline(TIMEOUT_MS, async (signal) =>
      queryBusy(await requestAccessToken(config, owner, stored.sealedToken), now, signal),
    );
    return { status: "ok", lastSyncAt: now, busyTimes };
  } catch (error) {
    logFailure("calendar-read-failed", error);
    return { status: statusAfter(error) };
  }
}

/** A calendar that cannot be read keeps the times of its last successful read. */
async function readOne(
  config: Config,
  stored: StoredCalendar,
  now: number,
): Promise<StoredCalendar | null> {
  if (!stored.isOn || stored.status === "sign-in-expired") return stored;
  return recordCalendar(config.DB, stored, await refresh(config, stored, now));
}

function toSource({ id, label, isOn, status, lastSyncAt }: StoredCalendar): CalendarSource {
  const connection =
    status === "blocked" ? ({ status } as const) : toConnection({ status, lastSyncAt });
  return { id, label, isOn, connection };
}

function toReading(stored: readonly StoredCalendar[]): CalendarReading {
  return {
    calendars: stored.map(toSource),
    busyTimes: stored
      .flatMap(({ id, busyTimes }) =>
        busyTimes.map(([start, end]) => ({ sourceId: id, start, end, title: null })),
      )
      .toSorted((a, b) => a.start - b.start),
  };
}

export async function readCalendars(
  config: Config,
  userId: string,
  now: number,
): Promise<CalendarReading> {
  const stored = await listCalendars(config.DB, userId);
  const reads = await Promise.all(stored.map((calendar) => readOne(config, calendar, now)));
  return toReading(reads.filter((calendar) => calendar !== null));
}

/** The times of the last read, without asking Google. */
export const storedCalendars = async (config: Config, userId: string): Promise<CalendarReading> =>
  toReading(await listCalendars(config.DB, userId));
