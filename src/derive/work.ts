import { type LocalDate, localDate, localMinuteOfDay } from "tinh-toan";
import type { Health } from "#app/derive/health.ts";
import { sleptLittle } from "#app/derive/learning.ts";
import {
  type Schedule,
  type Span,
  isCovered,
  readSchedule,
  unreadFrom,
} from "#app/derive/schedule.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import { clockOf, duration, weekdayIndex } from "#shared/format.ts";
import type { CalendarLabel, CalendarSource } from "#shared/snapshot.ts";

export const WORK_START = 540;
export const WORK_END = 1110;
const HARD_TASK_MINUTES = 60;
const SMALL_TASK_MINUTES = 25;
const DAY_END = 1440;

/** The part of a busy stretch that falls on one day, in minutes after its midnight. */
type DayPart = Span & {
  /** The whole stretch: below 0 when it began the day before, past 1440 when it runs on. */
  readonly whole: Span;
};

export type Meeting = DayPart & {
  readonly isPast: boolean;
  /** `Họp 11:00–12:00` */
  readonly label: string;
};

export type WorkState =
  | "not-connected"
  | "all-off"
  /** Calendars are on, but what was read of them does not reach the end of today. */
  | "unreadable"
  | "weekend"
  | "no-meetings"
  | "before-work"
  | "free"
  | "in-meeting"
  | "done"
  | "after-work";

/** Every time is in minutes after today's local midnight. */
export type Workday = {
  readonly state: WorkState;
  /** False when nothing is known about today's meetings, so no schedule should be drawn. */
  readonly isKnown: boolean;
  /** The hours drawn: 9:00 to 18:30, wider when a meeting falls outside them. */
  readonly start: number;
  readonly end: number;
  readonly now: number;
  readonly meetings: readonly Meeting[];
  readonly freeSlot: { readonly from: number; readonly to: number } | null;
  readonly currentMeeting: Meeting | null;
  readonly nextMeeting: Meeting | null;
  /** Overlapping meetings are counted once. */
  readonly meetingMinutes: number;
  readonly sentence: Sentence;
  readonly headline: string;
  readonly advice: string;
  /** Set when a short night should soften the advice for the current free slot. */
  readonly sleepNote: string | null;
  /** One sentence per calendar that is on but could not be read last time. */
  readonly problems: readonly string[];
};

type Wording = Pick<Workday, "sentence" | "headline" | "advice">;
type Facts = Omit<Workday, keyof Wording | "state" | "isKnown" | "sleepNote" | "problems"> & {
  /** Whole meetings with back-to-back ones joined. */
  readonly blocks: readonly Span[];
};

const isWeekend = (date: LocalDate) => weekdayIndex(date) % 6 === 0;

/**
 * Meetings by local date, in minutes after midnight. Google only says that a time is busy, so busy
 * time counts as a meeting from Monday to Friday and is left out at the weekend.
 */
export function meetingsByDate({ zone }: Health, { busy }: Schedule): Map<LocalDate, DayPart[]> {
  const byDate = new Map<LocalDate, DayPart[]>();
  for (const span of busy) {
    let from = span.start;
    while (from < span.end) {
      const stamp = zone.stampAt(from);
      const date = localDate(stamp);
      const start = localMinuteOfDay(stamp);
      const wholeEnd = start + Math.round((span.end - from) / 60_000);
      const whole = { start: start - Math.round((from - span.start) / 60_000), end: wholeEnd };
      const end = Math.min(DAY_END, wholeEnd);
      if (!isWeekend(date) && end > start) {
        byDate.set(date, [...(byDate.get(date) ?? []), { start, end, whole }]);
      }
      from += Math.max(1, DAY_END - start) * 60_000;
    }
  }
  return byDate;
}

export function totalMinutes(spans: readonly Span[]): number {
  return spans.reduce((sum, { start, end }) => sum + end - start, 0);
}

function joinTouching(spans: readonly Span[]): Span[] {
  const joined: Span[] = [];
  for (const span of spans) {
    const last = joined.at(-1);
    if (last && span.start <= last.end) {
      joined[joined.length - 1] = { start: last.start, end: span.end };
    } else joined.push(span);
  }
  return joined;
}

function slotAdvice(minutes: number): string {
  if (minutes >= HARD_TASK_MINUTES) return "đủ cho một việc khó";
  return minutes >= SMALL_TASK_MINUTES ? "đủ cho một việc nhỏ" : "vừa để nghỉ một chút";
}

export const asSentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
const pill = (text: string) => ({ pill: text, tone: "screen" }) as const;

function findFree(day: Pick<Facts, "now" | "currentMeeting" | "nextMeeting">) {
  const { now, currentMeeting, nextMeeting } = day;
  if (now < WORK_START || now >= WORK_END || currentMeeting) return null;
  return { from: now, to: Math.min(nextMeeting?.start ?? WORK_END, WORK_END) };
}

function readFacts(health: Health, schedule: Schedule): Facts {
  const now = localMinuteOfDay(health.now);
  const spans = scheduleGap(health, schedule)
    ? []
    : (meetingsByDate(health, schedule).get(health.today) ?? []);
  const meetings = spans.map((part) => ({
    ...part,
    isPast: part.end <= now,
    label: `Họp ${clockOf(part.whole.start)}–${clockOf(part.whole.end)}`,
  }));
  const hours = {
    now,
    start: Math.min(WORK_START, ...spans.map(({ start }) => start)),
    end: Math.max(WORK_END, ...spans.map(({ end }) => end)),
    currentMeeting: meetings.find(({ start, end }) => start <= now && now < end) ?? null,
    nextMeeting: meetings.find(({ start }) => start > now) ?? null,
  };
  return {
    ...hours,
    meetings,
    blocks: joinTouching(spans.map(({ whole }) => whole)),
    freeSlot: findFree(hours),
    meetingMinutes: totalMinutes(spans),
  };
}

/** Null when the calendars can answer for today. */
export function scheduleGap(
  { today }: Health,
  schedule: Schedule,
): "not-connected" | "all-off" | "unreadable" | null {
  if (schedule.status !== "ok") return schedule.status;
  return isCovered(schedule, today) ? null : "unreadable";
}

function readState(health: Health, schedule: Schedule, facts: Facts): WorkState {
  const gap = scheduleGap(health, schedule);
  if (gap) return gap;
  if (isWeekend(health.today)) return "weekend";
  const { currentMeeting, nextMeeting, meetings, now } = facts;
  if (currentMeeting) return "in-meeting";
  if (now >= WORK_END) return "after-work";
  if (meetings.length === 0) return "no-meetings";
  if (!nextMeeting) return "done";
  return now < WORK_START ? "before-work" : "free";
}

function describeFree({ freeSlot, nextMeeting, now }: Facts): Wording {
  const to = freeSlot?.to ?? now;
  const until = nextMeeting && nextMeeting.start > to ? "hết giờ làm" : "buổi họp kế";
  const advice = slotAdvice(to - now);
  return {
    sentence: ["Bạn đang trống tới ", pill(clockOf(to)), `, ${advice}.`],
    headline: `Trống ${duration(to - now)} tới ${until}`,
    advice: asSentence(advice),
  };
}

function describeMeeting({ blocks, now }: Facts): Wording {
  const index = blocks.findIndex((block) => block.start <= now && now < block.end);
  const end = blocks[index]?.end ?? now;
  const next = blocks[index + 1];
  const after = next ? `trống ${duration(next.start - end)}` : "hết họp";
  const advice = end > DAY_END ? "Buổi này kéo sang ngày mai." : `Sau đó ${after}.`;
  return {
    sentence: ["Bạn đang họp tới ", pill(clockOf(end)), `. ${advice}`],
    headline: `Đang họp tới ${clockOf(end)}`,
    advice,
  };
}

function describeOpenEnd(headline: string, { freeSlot }: Facts): Wording {
  if (!freeSlot) {
    const advice = "Cả ngày trống, hợp để làm việc khó.";
    return { sentence: [`${headline}. ${advice}`], headline, advice };
  }
  const left = freeSlot.to - freeSlot.from;
  const advice = slotAdvice(left);
  return {
    sentence: [`${headline}. Còn `, pill(duration(left)), `, ${advice}.`],
    headline,
    advice: `Còn ${duration(left)}, ${advice}.`,
  };
}

function describeAfterWork({ meetingMinutes, nextMeeting }: Facts): Wording {
  const headline = "Hết giờ làm rồi";
  if (nextMeeting) {
    const next = clockOf(nextMeeting.start);
    return {
      sentence: [`${headline}. Buổi họp kế lúc `, pill(next), "."],
      headline,
      advice: `Buổi họp kế lúc ${next}.`,
    };
  }
  if (meetingMinutes === 0) {
    const advice = "Hôm nay bạn không có họp.";
    return { sentence: [`${headline}. ${advice}`], headline, advice };
  }
  return {
    sentence: [`${headline}. Hôm nay bạn họp `, pill(duration(meetingMinutes)), "."],
    headline,
    advice: `Hôm nay bạn họp ${duration(meetingMinutes)}.`,
  };
}

function describeBeforeWork({ meetings, nextMeeting, now, meetingMinutes }: Facts): Wording {
  const next = clockOf(nextMeeting?.start ?? now);
  const which = nextMeeting === meetings[0] ? "đầu tiên" : "kế";
  const advice = `Hôm nay họp ${duration(meetingMinutes)}.`;
  return {
    sentence: [`Buổi họp ${which} lúc `, pill(next), `. ${advice}`],
    headline: `Buổi họp ${which} lúc ${next}`,
    advice,
  };
}

const fixed = (sentence: string, headline: string, advice: string) => (): Wording => ({
  sentence: [sentence],
  headline,
  advice,
});

const WORDING: Record<WorkState, (facts: Facts) => Wording> = {
  "not-connected": fixed(
    "App chưa đọc lịch nào, nên chưa biết hôm nay bạn trống lúc nào.",
    "App chưa đọc lịch nào",
    "Chọn lịch trong Cài đặt để biết hôm nay bạn trống lúc nào.",
  ),
  "all-off": fixed(
    "Các lịch đang tắt, nên app chưa biết hôm nay bạn trống lúc nào.",
    "Các lịch đang tắt",
    "Bật lịch trong Cài đặt để biết hôm nay bạn trống lúc nào.",
  ),
  unreadable: fixed(
    "App chưa đọc được lịch, nên chưa biết hôm nay bạn trống lúc nào.",
    "App chưa đọc được lịch",
    "Mở Cài đặt để xem lịch nào đang vướng.",
  ),
  weekend: fixed("Cuối tuần rồi, nghỉ ngơi thôi.", "Cuối tuần rồi", "Nghỉ ngơi thôi."),
  "no-meetings": (facts) => describeOpenEnd("Hôm nay không có họp", facts),
  "before-work": describeBeforeWork,
  free: describeFree,
  "in-meeting": describeMeeting,
  done: (facts) => describeOpenEnd("Hôm nay hết họp rồi", facts),
  "after-work": describeAfterWork,
};

const CALENDAR_NAMES: Record<CalendarLabel, string> = {
  personal: "Lịch cá nhân",
  work: "Lịch công ty",
};

function describeUse(source: CalendarSource, health: Health): string {
  const end = unreadFrom(source, health);
  if (end === null) return "Lịch này chưa được tính.";
  return health.today < end ? "Giờ họp có thể đã cũ." : "App chưa biết giờ họp hôm nay.";
}

function describeProblem(source: CalendarSource, health: Health): string {
  const { label, connection } = source;
  const name = CALENDAR_NAMES[label];
  if (connection.status === "blocked") {
    return label === "work"
      ? "Công ty chưa cho phép đọc lịch, nên giờ họp có thể thiếu."
      : `${name} chưa được phép đọc, nên giờ họp có thể thiếu.`;
  }
  const use = describeUse(source, health);
  if (connection.status === "sign-in-expired") return `${name} cần đăng nhập lại. ${use}`;
  return `Chưa đọc được ${name.toLowerCase()} mới nhất. ${use}`;
}

export function readWorkday(health: Health): Workday {
  const schedule = readSchedule(health);
  const facts = readFacts(health, schedule);
  const state = readState(health, schedule, facts);
  const isWorking = state === "free" || state === "done" || state === "no-meetings";
  const freeSlot = isWorking ? facts.freeSlot : null;
  const canWork = freeSlot !== null && freeSlot.to - freeSlot.from >= SMALL_TASK_MINUTES;
  const { blocks: _, ...shown } = facts;
  return {
    ...shown,
    ...WORDING[state](facts),
    state,
    isKnown: scheduleGap(health, schedule) === null,
    freeSlot,
    sleepNote: canWork && sleptLittle(health) ? "Đêm qua ngủ ít, nên làm một việc thôi." : null,
    problems: schedule.problems.map((source) => describeProblem(source, health)),
  };
}

export type WorkSlot = Span & {
  readonly id: string;
  readonly name: string;
  readonly kind: "past" | "free" | "ahead";
  readonly length: string;
  readonly detail: string;
  readonly label: string;
};

function meetingSlot({ start, end, whole, isPast, label }: Meeting, now: number): WorkSlot {
  const running = start <= now ? ", đang họp" : "";
  const status = isPast ? ", đã xong" : running;
  const length = duration(whole.end - whole.start);
  return {
    id: `${start}`,
    start,
    end,
    kind: isPast ? "past" : "ahead",
    name: clockOf(whole.start),
    length,
    detail: `${clockOf(whole.start)}–${clockOf(whole.end)}${status}`,
    label: `${label}, ${length}${status}`,
  };
}

/** Today's meetings and the free slot in time order, and the one to show first. */
export function readSlots(day: Workday): {
  readonly slots: readonly WorkSlot[];
  readonly firstId: string | null;
} {
  const { meetings, freeSlot, currentMeeting, nextMeeting, now } = day;
  const slots = meetings.map((meeting) => meetingSlot(meeting, now));
  if (!freeSlot) {
    const first = currentMeeting ?? nextMeeting ?? meetings.at(-1);
    return { slots, firstId: first ? `${first.start}` : null };
  }
  const { from, to } = freeSlot;
  const length = duration(to - from);
  slots.push({
    id: "free",
    start: from,
    end: to,
    kind: "free",
    name: "Trống",
    length,
    detail: `trống tới ${clockOf(to)}`,
    label: `Trống ${length}, tới ${clockOf(to)}`,
  });
  return { slots: slots.toSorted((a, b) => a.start - b.start), firstId: "free" };
}
