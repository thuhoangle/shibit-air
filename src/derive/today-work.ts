import type { Health } from "#app/derive/health.ts";
import { type Workday, readWorkday } from "#app/derive/work.ts";
import { clockOf, duration } from "#shared/format.ts";

export type WorkBar = {
  readonly x: number;
  readonly width: number;
  readonly kind: "past" | "free" | "ahead";
};

export type WorkCard = {
  readonly headline: string;
  readonly advice: string;
  readonly problem: string | null;
  /** What to press when nothing is known about today. */
  readonly choose: string;
  /** Null when nothing is known about today's meetings. */
  readonly day: {
    readonly aside: string;
    readonly bars: readonly WorkBar[];
    readonly now: { readonly x: number; readonly labelX: number; readonly label: string } | null;
    readonly labels: { readonly start: string; readonly end: string };
    readonly next: { readonly x: number; readonly label: string } | null;
    readonly summary: string;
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

function drawDay(day: Workday): WorkCard["day"] {
  const { start, end, now, meetings, freeSlot, nextMeeting, meetingMinutes } = day;
  const x = (minute: number) => ((minute - start) * WORK_WIDTH) / (end - start);
  const bar = (from: number, to: number, kind: WorkBar["kind"]): WorkBar => ({
    x: x(from),
    width: x(to) - x(from),
    kind,
  });
  return {
    aside: meetingMinutes > 0 ? `Họp ${duration(meetingMinutes)}` : "Không có họp",
    bars: [
      ...(freeSlot ? [bar(freeSlot.from, freeSlot.to, "free")] : []),
      ...meetings.map((meeting) =>
        bar(meeting.start, meeting.end, meeting.isPast ? "past" : "ahead"),
      ),
    ],
    now: now >= start && now <= end ? markNow(x(now), now) : null,
    labels: { start: clockOf(start), end: clockOf(end) },
    next: nextMeeting && labelNext(x(nextMeeting.start), nextMeeting.start),
    summary: [
      `Lịch từ ${clockOf(start)} đến ${clockOf(end)}`,
      ...meetings.map(({ label }) => label),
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
  };
}
