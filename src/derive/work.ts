import { type LocalDate, localDate, localMinuteOfDay } from "tinh-toan";
import type { Health } from "#app/derive/health.ts";
import { sleptLittle } from "#app/derive/learning.ts";
import {
  type CalendarEvent,
  type Schedule,
  type Span,
  neverRead,
  readSchedule,
  scheduleGap,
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

/** The part of an event that falls on one day, in minutes after its midnight. */
type DayPart = CalendarEvent & {
  /** Null when the calendar gave no name. */
  readonly title: string | null;
  /** The whole stretch: below 0 when it began the day before, past 1440 when it runs on. */
  readonly whole: Span;
};

export type DayEvent = DayPart & {
  readonly isPast: boolean;
  /** `Họp 11:00–12:00` or `Việc cá nhân 17:30–18:15` */
  readonly label: string;
};

export type WorkState =
  | "not-connected"
  | "all-off"
  /** Calendars are on, but what was read of them does not reach the end of today. */
  | "unreadable"
  | "weekend"
  | "no-events"
  | "before-work"
  | "free"
  | "in-meeting"
  | "in-personal"
  | "done"
  | "after-work";

/** Every time is in minutes after today's local midnight. */
export type Workday = {
  readonly state: WorkState;
  /** False when nothing is known about today's meetings, so no schedule should be drawn. */
  readonly isKnown: boolean;
  /** The hours drawn: 9:00 to 18:30, wider when an event falls outside them. */
  readonly start: number;
  readonly end: number;
  readonly now: number;
  readonly events: readonly DayEvent[];
  /** The same time cut into single events where names are known. Only for showing. */
  readonly named: readonly DayEvent[];
  readonly freeSlot: { readonly from: number; readonly to: number } | null;
  readonly currentEvent: DayEvent | null;
  readonly nextEvent: DayEvent | null;
  /** Work only, and overlapping meetings are counted once. */
  readonly meetingMinutes: number;
  /** False when some work calendar was never read, so "no meetings" cannot be said. */
  readonly knowsMeetings: boolean;
  readonly sentence: Sentence;
  readonly headline: string;
  readonly advice: string;
  /** Set when a short night should soften the advice for the current free slot. */
  readonly sleepNote: string | null;
  /** What is wrong with the calendars that are on, without saying the same thing twice. */
  readonly problems: readonly string[];
};

type Block = Pick<CalendarEvent, "start" | "end" | "kind">;
type Wording = Pick<Workday, "sentence" | "headline" | "advice">;
type Facts = Omit<Workday, keyof Wording | "state" | "isKnown" | "sleepNote" | "problems"> & {
  /** Whole events, with back-to-back ones of one kind joined. */
  readonly blocks: readonly Block[];
  readonly emptyHeadline: string;
  readonly hasUnread: boolean;
};

const isWeekend = (date: LocalDate) => weekdayIndex(date) % 6 === 0;

/**
 * Events by local date, in minutes after midnight. All busy time in a work calendar counts as a
 * meeting, whatever its name. The weekend is left out.
 */
export function eventsByDate(
  { zone }: Health,
  events: Schedule["events"],
): Map<LocalDate, DayPart[]> {
  const byDate = new Map<LocalDate, DayPart[]>();
  for (const { kind, titles, starting, ...span } of events) {
    const title = titles.join(", ") || null;
    let from = span.start;
    while (from < span.end) {
      const stamp = zone.stampAt(from);
      const date = localDate(stamp);
      const start = localMinuteOfDay(stamp);
      const wholeEnd = start + Math.round((span.end - from) / 60_000);
      const whole = { start: start - Math.round((from - span.start) / 60_000), end: wholeEnd };
      const end = Math.min(DAY_END, wholeEnd);
      if (!isWeekend(date) && end > start) {
        const part = { start, end, whole, kind, title, titles, starting };
        byDate.set(date, [...(byDate.get(date) ?? []), part]);
      }
      from += Math.max(1, DAY_END - start) * 60_000;
    }
  }
  return byDate;
}

export function totalMinutes(spans: readonly Span[]): number {
  return spans.reduce((sum, { start, end }) => sum + end - start, 0);
}

export const meetingMinutes = (events: readonly Block[]): number =>
  totalMinutes(events.filter(({ kind }) => kind === "work"));

function joinTouching(blocks: readonly Block[]): Block[] {
  const joined: Block[] = [];
  for (const block of blocks) {
    const last = joined.at(-1);
    if (last && last.kind === block.kind && block.start <= last.end) {
      joined[joined.length - 1] = { ...last, end: block.end };
    } else joined.push(block);
  }
  return joined;
}

function slotAdvice(minutes: number): string {
  if (minutes >= HARD_TASK_MINUTES) return "đủ cho một việc khó";
  return minutes >= SMALL_TASK_MINUTES ? "đủ cho một việc nhỏ" : "vừa để nghỉ một chút";
}

const capitalize = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
export const asSentence = (text: string) => `${capitalize(text)}.`;
const pill = (text: string) => ({ pill: text, tone: "screen" }) as const;
export const FREE_UNKNOWN = "Có lịch chưa đọc được, nên chưa rõ lúc nào trống.";

function findFree(day: Pick<Facts, "now" | "currentEvent" | "nextEvent">) {
  const { now, currentEvent, nextEvent } = day;
  if (now < WORK_START || now >= WORK_END || currentEvent) return null;
  return { from: now, to: Math.min(nextEvent?.start ?? WORK_END, WORK_END) };
}

/** What was read of the meetings, as a total or as the least there can be. */
export const meetingTotal = (day: Pick<Workday, "meetingMinutes" | "knowsMeetings">): string =>
  `${day.knowsMeetings ? "" : "ít nhất "}${duration(day.meetingMinutes)}`;

export const KIND_NAMES: Record<CalendarLabel, string> = { work: "Công việc", personal: "Cá nhân" };
const TIME_NAMES: Record<CalendarLabel, string> = { work: "Họp", personal: "Việc cá nhân" };

const toDayEvent = (part: DayPart, now: number): DayEvent => ({
  ...part,
  isPast: part.end <= now,
  label: `${TIME_NAMES[part.kind]} ${clockOf(part.whole.start)}–${clockOf(part.whole.end)}`,
});

function describeEmpty(schedule: Schedule, knowsMeetings: boolean): string {
  if (knowsMeetings) return "Hôm nay không có họp";
  return schedule.knowsMeetings ? "Hôm nay chưa thấy buổi họp nào" : "Hôm nay lịch cá nhân trống";
}

function readFacts(health: Health, schedule: Schedule): Facts {
  const now = localMinuteOfDay(health.now);
  const isKnown = scheduleGap(schedule, health.today) === null;
  const partsOf = (all: Schedule["events"]) =>
    isKnown ? (eventsByDate(health, all).get(health.today) ?? []) : [];
  const parts = partsOf(schedule.events);
  const events = parts.map((part) => toDayEvent(part, now));
  const hours = {
    now,
    start: Math.min(WORK_START, ...parts.map(({ start }) => start)),
    end: Math.max(WORK_END, ...parts.map(({ end }) => end)),
    currentEvent: events.find(({ start, end }) => start <= now && now < end) ?? null,
    nextEvent: events.find(({ start }) => start > now) ?? null,
  };
  const missing = neverRead(schedule, health);
  const knowsMeetings = schedule.knowsMeetings && !missing.has("work");
  const hasUnread = missing.size > 0;
  return {
    ...hours,
    events,
    named: partsOf(schedule.named).map((part) => toDayEvent(part, now)),
    blocks: joinTouching(parts.map(({ whole, kind }) => ({ ...whole, kind }))),
    freeSlot: hasUnread ? null : findFree(hours),
    meetingMinutes: meetingMinutes(parts),
    knowsMeetings,
    emptyHeadline: describeEmpty(schedule, knowsMeetings),
    hasUnread,
  };
}

function readFreeState({ nextEvent, events, now }: Facts): WorkState {
  if (now >= WORK_END) return "after-work";
  if (events.length === 0) return "no-events";
  if (!nextEvent) return "done";
  return now < WORK_START ? "before-work" : "free";
}

function readState(health: Health, schedule: Schedule, facts: Facts): WorkState {
  const gap = scheduleGap(schedule, health.today);
  if (gap) return gap;
  if (isWeekend(health.today)) return "weekend";
  if (!facts.currentEvent) return readFreeState(facts);
  return facts.currentEvent.kind === "work" ? "in-meeting" : "in-personal";
}

const NEXT_NAMES: Record<CalendarLabel, string> = {
  work: "buổi họp kế",
  personal: "việc cá nhân",
};

function describeNext({ kind, start }: Block): Wording {
  const name = capitalize(NEXT_NAMES[kind]);
  const time = clockOf(start);
  return {
    sentence: [`${name} lúc `, pill(time), `. ${FREE_UNKNOWN}`],
    headline: `${name} lúc ${time}`,
    advice: FREE_UNKNOWN,
  };
}

function describeFree({ freeSlot, nextEvent, now, hasUnread }: Facts): Wording {
  if (hasUnread && nextEvent) return describeNext(nextEvent);
  const to = freeSlot?.to ?? now;
  const until = nextEvent && nextEvent.start <= to ? NEXT_NAMES[nextEvent.kind] : "hết giờ làm";
  const advice = slotAdvice(to - now);
  return {
    sentence: ["Bạn đang trống tới ", pill(clockOf(to)), `, ${advice}.`],
    headline: `Trống ${duration(to - now)} tới ${until}`,
    advice: asSentence(advice),
  };
}

const BUSY_WORDS = {
  work: { doing: "đang họp", overnight: "Buổi này kéo sang ngày mai.", last: "hết họp" },
  personal: {
    doing: "đang có việc cá nhân",
    overnight: "Việc này kéo sang ngày mai.",
    last: "hết lịch",
  },
} as const;
const STARTS_RIGHT_AFTER: Record<CalendarLabel, string> = {
  work: "có họp",
  personal: "có việc cá nhân",
};

function whatFollowsGap({ end, kind }: Block, next: Block | undefined): string {
  if (!next) return `Sau đó ${BUSY_WORDS[kind].last}.`;
  return `Sau đó trống ${duration(next.start - end)}.`;
}

function whatIsKnownNext(next: Block | undefined): string {
  if (!next) return "Sau đó chưa rõ, vì có lịch chưa đọc được.";
  return `${capitalize(NEXT_NAMES[next.kind])} lúc ${clockOf(next.start)}.`;
}

function whatFollows(block: Block, next: Block | undefined, facts: Facts): string {
  if (next && next.start <= block.end) return `Sau đó ${STARTS_RIGHT_AFTER[next.kind]}.`;
  const isLastMeeting = !next && block.kind === "work" && facts.knowsMeetings;
  return facts.hasUnread && !isLastMeeting ? whatIsKnownNext(next) : whatFollowsGap(block, next);
}

const describeBusy =
  (kind: CalendarLabel) =>
  (facts: Facts): Wording => {
    const { blocks, now } = facts;
    const index = blocks.findIndex((block) => block.start <= now && now < block.end);
    const block = blocks[index] ?? { start: now, end: now, kind };
    const { doing, overnight } = BUSY_WORDS[kind];
    const end = clockOf(block.end);
    const advice = block.end > DAY_END ? overnight : whatFollows(block, blocks[index + 1], facts);
    return {
      sentence: [`Bạn ${doing} tới `, pill(end), `. ${advice}`],
      headline: `${capitalize(doing)} tới ${end}`,
      advice,
    };
  };

function describeOpenEnd(headline: string, { freeSlot, hasUnread }: Facts): Wording {
  if (!freeSlot) {
    const advice = hasUnread ? FREE_UNKNOWN : "Cả ngày trống, hợp để làm việc khó.";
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

const describeNoEvents = (facts: Facts): Wording => describeOpenEnd(facts.emptyHeadline, facts);

function endOf({ meetingMinutes: minutes, knowsMeetings, hasUnread }: Facts): string {
  if (minutes > 0) {
    return knowsMeetings ? "Hôm nay hết họp rồi" : "Hôm nay chưa thấy buổi họp nào nữa";
  }
  return hasUnread ? "Hôm nay chưa thấy việc nào nữa" : "Hôm nay hết lịch rồi";
}

const describeDone = (facts: Facts): Wording => describeOpenEnd(endOf(facts), facts);

function describeAfterWork(facts: Facts): Wording {
  const { meetingMinutes: minutes, nextEvent, knowsMeetings } = facts;
  const headline = "Hết giờ làm rồi";
  if (nextEvent) {
    const name = capitalize(NEXT_NAMES[nextEvent.kind]);
    const next = clockOf(nextEvent.start);
    return {
      sentence: [`${headline}. ${name} lúc `, pill(next), "."],
      headline,
      advice: `${name} lúc ${next}.`,
    };
  }
  if (minutes === 0) {
    const advice = knowsMeetings ? "Hôm nay bạn không có họp." : "Nghỉ ngơi thôi.";
    return { sentence: [`${headline}. ${advice}`], headline, advice };
  }
  return {
    sentence: [
      `${headline}. Hôm nay bạn họp ${knowsMeetings ? "" : "ít nhất "}`,
      pill(duration(minutes)),
      ".",
    ],
    headline,
    advice: `Hôm nay bạn họp ${meetingTotal(facts)}.`,
  };
}

function describeAmount(facts: Facts): string {
  const { meetingMinutes: minutes, events, knowsMeetings } = facts;
  if (minutes > 0) return `Hôm nay họp ${meetingTotal(facts)}.`;
  return knowsMeetings ? "Hôm nay không có họp." : `Hôm nay có ${events.length} việc cá nhân.`;
}

function describeBeforeWork(facts: Facts): Wording {
  const { events, nextEvent, now, knowsMeetings } = facts;
  const next = clockOf(nextEvent?.start ?? now);
  const isFirstMeeting = knowsMeetings && nextEvent === events.find(({ kind }) => kind === "work");
  const name = isFirstMeeting
    ? "Buổi họp đầu tiên"
    : capitalize(NEXT_NAMES[nextEvent?.kind ?? "work"]);
  const advice = describeAmount(facts);
  return {
    sentence: [`${name} lúc `, pill(next), `. ${advice}`],
    headline: `${name} lúc ${next}`,
    advice,
  };
}

const fixed = (sentence: string, headline: string, advice: string) => (): Wording => ({
  sentence: [sentence],
  headline,
  advice,
});

const noCalendar = fixed(
  "App chưa đọc lịch nào, nên chưa biết hôm nay bạn trống lúc nào.",
  "App chưa đọc lịch nào",
  "Chọn lịch để biết hôm nay bạn trống lúc nào.",
);

const WORDING: Record<WorkState, (facts: Facts) => Wording> = {
  "not-connected": noCalendar,
  "all-off": noCalendar,
  unreadable: fixed(
    "App chưa đọc được lịch, nên chưa biết hôm nay bạn trống lúc nào.",
    "App chưa đọc được lịch",
    "Mở Cài đặt để xem lịch nào đang vướng.",
  ),
  weekend: fixed("Cuối tuần rồi, nghỉ ngơi thôi.", "Cuối tuần rồi", "Nghỉ ngơi thôi."),
  "no-events": describeNoEvents,
  "before-work": describeBeforeWork,
  free: describeFree,
  "in-meeting": describeBusy("work"),
  "in-personal": describeBusy("personal"),
  done: describeDone,
  "after-work": describeAfterWork,
};

const CALENDAR_NAMES: Record<CalendarLabel, string> = {
  personal: "Lịch cá nhân",
  work: "Lịch công ty",
};

const TIMES: Record<CalendarLabel, string> = { personal: "giờ việc cá nhân", work: "giờ họp" };

function describeUse(source: CalendarSource, health: Health): string {
  const end = unreadFrom(source, health);
  if (end === null) return "Lịch này chưa được tính.";
  const times = TIMES[source.label];
  return health.today < end
    ? `${capitalize(times)} có thể đã cũ.`
    : `App chưa biết ${times} hôm nay.`;
}

function describeProblem(source: CalendarSource, health: Health): string {
  const { label, connection } = source;
  const name = CALENDAR_NAMES[label];
  if (connection.status === "blocked") {
    return label === "work"
      ? "Công ty chưa cho phép đọc lịch, nên giờ họp có thể thiếu."
      : `${name} chưa được phép đọc, nên ${TIMES[label]} có thể thiếu.`;
  }
  const use = describeUse(source, health);
  if (connection.status === "sign-in-expired") return `${name} cần đăng nhập lại. ${use}`;
  return `Chưa đọc được ${name.toLowerCase()} mới nhất. ${use}`;
}

export function readWorkday(health: Health): Workday {
  const schedule = readSchedule(health);
  const facts = readFacts(health, schedule);
  const state = readState(health, schedule, facts);
  const isWorking = state === "free" || state === "done" || state === "no-events";
  const freeSlot = isWorking ? facts.freeSlot : null;
  const canWork = freeSlot !== null && freeSlot.to - freeSlot.from >= SMALL_TASK_MINUTES;
  const { blocks: _, emptyHeadline: _headline, hasUnread: _unread, ...shown } = facts;
  return {
    ...shown,
    ...WORDING[state](facts),
    state,
    isKnown: scheduleGap(schedule, health.today) === null,
    freeSlot,
    sleepNote: canWork && sleptLittle(health) ? "Đêm qua ngủ ít, nên làm một việc thôi." : null,
    problems: [...new Set(schedule.problems.map((source) => describeProblem(source, health)))],
  };
}

export type WorkSlot = Span & {
  readonly id: string;
  readonly name: string;
  readonly phase: "past" | "free" | "ahead";
  /** Null for the free slot. */
  readonly kind: CalendarLabel | null;
  readonly title: string | null;
  readonly length: string;
  readonly detail: string;
  readonly label: string;
};

const RUNNING: Record<CalendarLabel, string> = {
  work: ", đang họp",
  personal: ", đang bận",
};

function eventSlot(event: DayEvent, now: number): WorkSlot {
  const { start, end, whole, isPast, label, kind, title } = event;
  const running = start <= now ? RUNNING[kind] : "";
  const status = isPast ? ", đã xong" : running;
  const length = duration(whole.end - whole.start);
  return {
    id: `${start}`,
    start,
    end,
    phase: isPast ? "past" : "ahead",
    kind,
    title,
    name: clockOf(whole.start),
    length,
    detail: `${clockOf(whole.start)}–${clockOf(whole.end)}${status}`,
    label: `${label}, ${length}${status}${title ? `: ${title}` : ""}`,
  };
}

/** Today's events and the free slot in time order, and the one to show first. */
export function readSlots(day: Workday): {
  readonly slots: readonly WorkSlot[];
  readonly firstId: string | null;
} {
  const { named, freeSlot, now } = day;
  const slots = named.map((event) => eventSlot(event, now));
  if (!freeSlot) {
    const first = named.find(({ end }) => end > now) ?? named.at(-1);
    return { slots, firstId: first ? `${first.start}` : null };
  }
  const { from, to } = freeSlot;
  const length = duration(to - from);
  slots.push({
    id: "free",
    start: from,
    end: to,
    phase: "free",
    kind: null,
    title: null,
    name: "Trống",
    length,
    detail: `trống tới ${clockOf(to)}`,
    label: `Trống ${length}, tới ${clockOf(to)}`,
  });
  return { slots: slots.toSorted((a, b) => a.start - b.start), firstId: "free" };
}
