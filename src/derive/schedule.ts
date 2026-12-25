import { localMinuteOfDay } from "tinh-toan";
import type { Health } from "#app/derive/health.ts";
import type { CalendarSource } from "#shared/snapshot.ts";

export type Span = { readonly start: number; readonly end: number };

export type Schedule = {
  readonly status: "not-connected" | "all-off" | "ok";
  /** Busy times of every calendar that is on, oldest first, with overlaps merged. */
  readonly busy: readonly Span[];
  /** Calendars that are on but could not be read last time. */
  readonly problems: readonly CalendarSource[];
};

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

export function readSchedule({ snapshot, zone }: Pick<Health, "snapshot" | "zone">): Schedule {
  const { calendars, busyTimes } = snapshot;
  const active = calendars.filter(({ isOn }) => isOn);
  if (active.length === 0) {
    const status = calendars.length === 0 ? "not-connected" : "all-off";
    return { status, busy: [], problems: [] };
  }
  const isMidnight = (at: number) => localMinuteOfDay(zone.stampAt(at)) === 0;
  const timed = busyTimes.filter(
    ({ sourceId, start, end }) =>
      active.some(({ id }) => id === sourceId) &&
      end > start &&
      // Whole days, such as leave, are neither a meeting nor a reason to wake up early.
      !(isMidnight(start) && isMidnight(end)),
  );
  return {
    status: "ok",
    busy: mergeSpans(timed),
    problems: active.filter(({ connection }) => connection.status !== "ok"),
  };
}
