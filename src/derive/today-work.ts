import type { Health } from "#app/derive/health.ts";
import { type DayEvent, KIND_NAMES, type Workday, readWorkday } from "#app/derive/work.ts";
import { clockOf, duration } from "#shared/format.ts";
import type { CalendarLabel } from "#shared/snapshot.ts";

export type WorkBar = {
  readonly x: number;
  readonly width: number;
  readonly phase: "past" | "free" | "ahead";
  readonly isPersonal: boolean;
};

export type WorkCard = {
  readonly headline: string;
  readonly advice: string;
  readonly problem: string | null;
  /** What to press when nothing is known about today. */
  readonly choose: string;
  /** Null when nothing is known about today's events. */
  readonly day: {
    /** Null when no work calendar was read. */
    readonly aside: string | null;
    readonly bars: readonly WorkBar[];
    readonly now: { readonly x: number; readonly labelX: number; readonly label: string } | null;
    readonly labels: { readonly start: string; readonly end: string };
    readonly next: { readonly x: number; readonly label: string } | null;
    readonly summary: string;
  } | null;
  /** The soonest event still to come today. */
  readonly next: {
    readonly lead: string;
    readonly time: string;
    readonly name: string;
    readonly kind: CalendarLabel;
  } | null;
};

export const WORK_WIDTH = 342;
const LABEL_ROOM = 44;
const HALF_LABEL = 18;

const markNow = (x: number, minute: number) => ({
  x,
  labelX: Math.min(Math.max(x, HALF_LABEL), WORK_WIDTH - HALF_LABEL),
  label: clockOf(minute),
});

/** Null when the label would run into the ones at either end. */
const labelNext = (x: number, minute: number) =>
  x > LABEL_ROOM && x < WORK_WIDTH - 2 * LABEL_ROOM ? { x, label: clockOf(minute) } : null;

function describeTotal({ meetingMinutes, knowsMeetings }: Workday): string | null {
  if (meetingMinutes > 0) return `Họp ${duration(meetingMinutes)}`;
  return knowsMeetings ? "Không có họp" : null;
}

const NEXT_LEADS: Record<CalendarLabel, string> = {
  work: "Buổi họp kế",
  personal: "Việc cá nhân",
};

/**
 * The next event to start, even within a busy stretch. Stretches are also cut where an event ends,
 * so names that were already there just before a piece are not starting with it.
 */
function findNext({ named, now }: Workday): Pick<DayEvent, "start" | "title" | "kind"> | null {
  for (const { start, kind, titles } of named) {
    if (start <= now) continue;
    const before = named.filter((event) => event.end === start && event.kind === kind);
    const running = new Set(before.flatMap((event) => event.titles));
    const starting = titles.filter((title) => !running.has(title));
    if (titles.length === 0 || starting.length > 0) {
      return { start, kind, title: starting.join(", ") || null };
    }
  }
  return null;
}

function readNext(day: Workday): WorkCard["next"] {
  const next = findNext(day);
  if (!next) return null;
  const { start, title, kind } = next;
  return {
    lead: NEXT_LEADS[kind],
    time: clockOf(start),
    name: title ?? KIND_NAMES[kind],
    kind,
  };
}

function drawDay(day: Workday): WorkCard["day"] {
  const { start, end, now, events, freeSlot } = day;
  const nextEvent = findNext(day);
  const x = (minute: number) => ((minute - start) * WORK_WIDTH) / (end - start);
  const place = (from: number, to: number) => ({ x: x(from), width: x(to) - x(from) });
  return {
    aside: describeTotal(day),
    bars: [
      ...(freeSlot
        ? [{ ...place(freeSlot.from, freeSlot.to), phase: "free" as const, isPersonal: false }]
        : []),
      ...events.map((event) => ({
        ...place(event.start, event.end),
        phase: event.isPast ? ("past" as const) : ("ahead" as const),
        isPersonal: event.kind === "personal",
      })),
    ],
    now: now >= start && now <= end ? markNow(x(now), now) : null,
    labels: { start: clockOf(start), end: clockOf(end) },
    next: nextEvent && labelNext(x(nextEvent.start), nextEvent.start),
    summary: [
      `Lịch từ ${clockOf(start)} đến ${clockOf(end)}`,
      ...events.map(({ label }) => label),
    ].join(", "),
  };
}

export function readWorkCard(health: Health): WorkCard {
  const day = readWorkday(health);
  return {
    headline: day.headline,
    advice: day.sleepNote ? `${day.advice} ${day.sleepNote}` : day.advice,
    choose: day.state === "unreadable" ? "Mở Cài đặt" : "Chọn lịch",
    problem: day.problems[0] ?? null,
    day: day.isKnown ? drawDay(day) : null,
    next: readNext(day),
  };
}
