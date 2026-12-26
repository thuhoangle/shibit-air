import type { TokenResponse } from "google-health/token.ts";
import { DAY_MINUTES, MINUTE_MS } from "tinh-toan/time.ts";
import { CALENDAR_DAYS_AHEAD } from "#shared/calendar-window.ts";
import type { BusyTime, CalendarSource, Snapshot } from "#shared/snapshot.ts";
import { CalendarError, withDeadline } from "#worker/calendar-request.ts";
import {
  type BusyStretch,
  type CalendarRead,
  type StoredCalendar,
  listCalendars,
  recordCalendar,
} from "#worker/calendar-store.ts";
import type { Config } from "#worker/config.ts";
import { type Day, type EventNames, UNKNOWN_NAMES, readEventNames } from "#worker/event-names.ts";
import { logFailure, requestAccess, statusAfter } from "#worker/google-access.ts";
import { toConnection } from "#worker/health-connection.ts";
import { nameStretch } from "#worker/name-stretch.ts";

const FREE_BUSY_URL = "https://www.googleapis.com/calendar/v3/freeBusy";
const DAY_MS = DAY_MINUTES * MINUTE_MS;
const DAYS_BACK = 35;

type FreeBusyCalendar = {
  readonly errors?: readonly unknown[];
  readonly busy?: readonly { readonly start: string; readonly end: string }[];
};
type FreeBusy = { readonly calendars?: Readonly<Record<string, FreeBusyCalendar>> };

export type CalendarReading = {
  readonly calendars: readonly CalendarSource[];
  readonly busyTimes: readonly BusyTime[];
};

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

async function refresh(access: Promise<TokenResponse>, now: number): Promise<CalendarRead> {
  try {
    const busyTimes = await withDeadline(async (signal) =>
      queryBusy((await access).access_token, now, signal),
    );
    return { status: "ok", lastSyncAt: now, busyTimes };
  } catch (error) {
    logFailure("calendar-read-failed", error);
    return { status: statusAfter(error) };
  }
}

type ReadCalendar = { readonly calendar: StoredCalendar; readonly names: EventNames };

/** A calendar that cannot be read keeps the times of its last successful read. */
async function readOne(
  config: Config,
  stored: StoredCalendar,
  now: number,
  namesOf: Day | null,
): Promise<ReadCalendar | null> {
  if (!stored.isOn || stored.status === "sign-in-expired") {
    return { calendar: stored, names: UNKNOWN_NAMES };
  }
  const { userId, id, sealedToken } = stored;
  const access = requestAccess(config, { userId, purpose: id }, sealedToken);
  const [read, names] = await Promise.all([
    refresh(access, now),
    namesOf ? readEventNames(access, namesOf) : UNKNOWN_NAMES,
  ]);
  // Last, so that a switch-off or another account connected during either read is seen here.
  const calendar = await recordCalendar(config.DB, stored, read);
  const isSame = calendar?.isOn && calendar.sealedToken === sealedToken;
  return calendar && { calendar, names: isSame ? names : UNKNOWN_NAMES };
}

async function readAll(
  config: Config,
  userId: string,
  now: number,
  namesOf: Day | null,
): Promise<ReadCalendar[]> {
  const stored = await listCalendars(config.DB, userId);
  const reads = await Promise.all(
    stored.map((calendar) => readOne(config, calendar, now, namesOf)),
  );
  return reads.filter((read) => read !== null);
}

function toSource({ id, label, isOn, status, lastSyncAt }: StoredCalendar): CalendarSource {
  const connection =
    status === "blocked" ? ({ status } as const) : toConnection({ status, lastSyncAt });
  return { id, label, isOn, connection, areNamesAllowed: null };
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
  const reads = await readAll(config, userId, now, null);
  return toReading(reads.map(({ calendar }) => calendar));
}

/** Only for the answer to the person who owns the calendars: it holds the names of their events. */
export async function readNamedCalendars(
  config: Config,
  userId: string,
  now: number,
  day: Day,
): Promise<CalendarReading & Pick<Snapshot, "namedTimes">> {
  const reads = await readAll(config, userId, now, day);
  return {
    ...toReading(reads.map(({ calendar }) => calendar)),
    calendars: reads.map(({ calendar, names }) => ({
      ...toSource(calendar),
      areNamesAllowed: names.areAllowed,
    })),
    namedTimes: reads.flatMap(({ calendar: { id, busyTimes }, names }) =>
      busyTimes
        .flatMap((stretch) => nameStretch(stretch, names.events))
        .map((piece) => ({ sourceId: id, ...piece })),
    ),
  };
}

/** The times of the last read, without asking Google. */
export const storedCalendars = async (config: Config, userId: string): Promise<CalendarReading> =>
  toReading(await listCalendars(config.DB, userId));
