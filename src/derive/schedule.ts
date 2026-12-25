import { type LocalDate, localDate } from "tinh-toan";
import { DAY_MINUTES, MINUTE_MS } from "tinh-toan/time.ts";
import type { Health } from "#app/derive/health.ts";
import { CALENDAR_DAYS_AHEAD } from "#shared/calendar-window.ts";
import type { CalendarSource, Snapshot } from "#shared/snapshot.ts";

const WHOLE_DAY_MS = 20 * 3_600_000;

export type Span = { readonly start: number; readonly end: number };

export type Schedule = {
  readonly status: "not-connected" | "all-off" | "ok";
  /** Busy times of every calendar that is on, oldest first, with overlaps merged. */
  readonly busy: readonly Span[];
  /** Calendars that are on but could not be read last time. */
  readonly problems: readonly CalendarSource[];
  /** The first date some calendar was not read to the end of; null when none was ever read. */
  readonly unreadFrom: LocalDate | null;
};

type Clock = Pick<Health, "zone">;

/** Null when the calendar was never read. */
export function unreadFrom({ connection }: CalendarSource, { zone }: Clock): LocalDate | null {
  if (connection.status === "blocked" || connection.lastSyncAt === null) return null;
  const readUntil = connection.lastSyncAt + CALENDAR_DAYS_AHEAD * DAY_MINUTES * MINUTE_MS;
  return localDate(zone.stampAt(readUntil));
}

/** Whether the calendars can answer for the whole of `date`. */
export const isCovered = (schedule: Schedule, date: LocalDate): boolean =>
  schedule.unreadFrom !== null && date < schedule.unreadFrom;

/** Null when the calendars can answer for the whole of `date`. */
export function scheduleGap(
  schedule: Schedule,
  date: LocalDate,
): "not-connected" | "all-off" | "unreadable" | null {
  if (schedule.status !== "ok") return schedule.status;
  return isCovered(schedule, date) ? null : "unreadable";
}

/** Overlapping times become one; back-to-back times stay apart. */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const merged: Span[] = [];
  for (const { start, end } of spans.toSorted((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && start < last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, end) };
    } else merged.push({ start, end });
  }
  return merged;
}

type Sources = Clock & { readonly snapshot: Pick<Snapshot, "calendars" | "busyTimes"> };

export function readSchedule({ snapshot, zone }: Sources): Schedule {
  const { calendars, busyTimes } = snapshot;
  const active = calendars.filter(({ isOn }) => isOn);
  if (active.length === 0) {
    const status = calendars.length === 0 ? "not-connected" : "all-off";
    return { status, busy: [], problems: [], unreadFrom: null };
  }
  const timed = busyTimes.filter(
    ({ sourceId, start, end }) =>
      active.some(({ id }) => id === sourceId) &&
      end > start &&
      // Whole days, such as leave, are neither a meeting nor a reason to wake up early. They need not
      // start at midnight here: the calendar's time zone is unknown and may differ from the phone's.
      end - start < WHOLE_DAY_MS,
  );
  const limits = active.flatMap((source) => unreadFrom(source, { zone }) ?? []);
  return {
    status: "ok",
    busy: mergeSpans(timed),
    problems: active.filter(({ connection }) => connection.status !== "ok"),
    unreadFrom: limits.toSorted()[0] ?? null,
  };
}
