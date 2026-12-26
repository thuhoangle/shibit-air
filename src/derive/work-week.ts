import { type LocalDate, localDate } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { type Health, average, datesEndingOn, median } from "#app/derive/health.ts";
import { sleptLittle } from "#app/derive/learning.ts";
import {
  type CalendarEvent,
  type Span,
  isCovered,
  neverRead,
  readSchedule,
  scheduleGap,
} from "#app/derive/schedule.ts";
import {
  FREE_UNKNOWN,
  WORK_END,
  WORK_START,
  asSentence,
  eventsByDate,
  meetingMinutes,
} from "#app/derive/work.ts";
import { clockOf, duration, shortWeekday, weekdayIndex, weekdayName } from "#shared/format.ts";

const DAYS_AHEAD = 5;
const NOON = 720;
const AFTERNOON = 780;
/** The scale never drops below this, so one short meeting does not draw a full bar. */
const FULL_BAR_MINUTES = 180;
const AFTERNOON_HEAVY_MINUTES = 120;
const AFTERNOON_HEAVY_SHARE = 0.75;
const USEFUL_BLOCK_MINUTES = 60;
const USUAL_WEEKS = 4;
const SAME_WEEK_MINUTES = 30;
const HEAVY_DAY_MINUTES = 180;
const COMPARED_NIGHTS = 14;
const NIGHTS_PER_GROUP = 5;
const SAME_SLEEP_MINUTES = 10;
const WEEK_BAR_FILL = 0.82;
const NIGHT_COUNTS = ["", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy"];

type Event = Pick<CalendarEvent, "start" | "end" | "kind">;
type Events = ReadonlyMap<LocalDate, readonly Event[]>;
type Day = {
  readonly date: LocalDate;
  readonly name: string;
  readonly events: readonly Event[];
  /** Of meetings only. */
  readonly minutes: number;
};
type Wording = { readonly title: string; readonly text: string };

/** Null when no calendar can say anything about meetings. */
function readEvents(health: Health): Events | null {
  const schedule = readSchedule(health);
  const isKnown = schedule.knowsMeetings && !scheduleGap(schedule, health.today);
  return isKnown ? eventsByDate(health, schedule.events) : null;
}

type History = { readonly events: Events; readonly firstDate: LocalDate };

/** A work calendar says nothing about the time before its first entry, so that time is not zero. */
function readHistory(health: Health): History | null {
  const events = readEvents(health);
  const first = readSchedule(health).events.find(({ kind }) => kind === "work");
  return events && first
    ? { events, firstDate: localDate(health.zone.stampAt(first.start)) }
    : null;
}

/** Monday of the week that holds `date`. */
export function mondayOf(date: LocalDate): LocalDate {
  return addDays(date, -((weekdayIndex(date) + 6) % 7));
}

function nextWeekdays(today: LocalDate): LocalDate[] {
  return Array.from({ length: DAYS_AHEAD + 4 }, (_, index) => addDays(today, index + 1))
    .filter((date) => weekdayIndex(date) % 6 !== 0)
    .slice(0, DAYS_AHEAD);
}

/** Leaves out the days that the last read did not reach. */
function readDays(health: Health, all: Events, dates: readonly LocalDate[]): Day[] {
  const schedule = readSchedule(health);
  return dates
    .filter((date) => isCovered(schedule, date))
    .map((date) => {
      const events = all.get(date) ?? [];
      return { date, name: weekdayName(date), events, minutes: meetingMinutes(events) };
    });
}

const lengthOf = ({ start, end }: Span) => end - start;

function longestFree(events: readonly Span[], start: number, end: number): Span {
  let longest: Span = { start, end: start };
  let from = start;
  for (const event of [...events, { start: end, end }]) {
    const free = { start: from, end: Math.min(event.start, end) };
    if (lengthOf(free) > lengthOf(longest)) longest = free;
    from = Math.max(from, event.end);
  }
  return longest;
}

type FreeTime = { readonly wholeHalf: "Sáng" | "Chiều" | null; readonly phrase: string };

/** Morning and afternoon are looked at apart, so a free block never runs through lunch. */
function longestFreeHalf({ events }: Day): FreeTime | null {
  const morning = longestFree(events, WORK_START, NOON);
  const afternoon = longestFree(events, AFTERNOON, WORK_END);
  if (lengthOf(afternoon) === WORK_END - AFTERNOON) {
    return { wholeHalf: "Chiều", phrase: "cả buổi chiều trống" };
  }
  if (lengthOf(morning) === NOON - WORK_START) {
    return { wholeHalf: "Sáng", phrase: "sáng trống 3 giờ" };
  }
  const longest = lengthOf(morning) >= lengthOf(afternoon) ? morning : afternoon;
  if (lengthOf(longest) < USEFUL_BLOCK_MINUTES) return null;
  return {
    wholeHalf: null,
    phrase: `trống từ ${clockOf(longest.start)} đến ${clockOf(longest.end)}`,
  };
}

function freeAdvice(day: Day): string {
  const free = longestFreeHalf(day);
  if (!free) return "Không có khoảng nào trống đủ một giờ.";
  if (free.wholeHalf === "Sáng") return asSentence(`${free.phrase} liền, để dành cho việc khó`);
  return asSentence(`${free.phrase}, hợp để làm việc khó`);
}

/** When the afternoon meetings begin, if they crowd the afternoon and leave the morning usable. */
function crowdedAfternoon({ events, minutes }: Day): number | null {
  const later = events.filter(({ end, kind }) => kind === "work" && end > NOON);
  const afternoon = later.reduce((sum, { start, end }) => sum + end - Math.max(start, NOON), 0);
  const isCrowded =
    afternoon >= AFTERNOON_HEAVY_MINUTES && afternoon >= minutes * AFTERNOON_HEAVY_SHARE;
  const morning = lengthOf(longestFree(events, WORK_START, NOON));
  if (!isCrowded || morning < USEFUL_BLOCK_MINUTES) return null;
  return Math.max(NOON, later[0]?.start ?? NOON);
}

type Ranking = {
  readonly busiest: Day | undefined;
  /** Among days that have meetings: a weekday without any may be a day off. */
  readonly lightest: Day | undefined;
  readonly hasEmptyDay: boolean;
};

const UNRANKED: Ranking = { busiest: undefined, lightest: undefined, hasEmptyDay: false };

function onlyDayWith(days: readonly Day[], minutes: number): Day | undefined {
  const matches = days.filter((day) => day.minutes === minutes);
  return matches.length === 1 ? matches[0] : undefined;
}

function rank(days: readonly Day[]): Ranking {
  const amounts = days.map(({ minutes }) => minutes);
  const withMeetings = days.filter(({ minutes }) => minutes > 0);
  const least = Math.min(...withMeetings.map(({ minutes }) => minutes));
  const most = Math.max(...amounts);
  return {
    busiest: most > 0 ? onlyDayWith(days, most) : undefined,
    lightest: least < most ? onlyDayWith(days, least) : undefined,
    hasEmptyDay: withMeetings.length < days.length,
  };
}

function describeBusiest(day: Day, { lightest }: Ranking, when: string): Wording {
  const title = `${day.name}${when} họp nhiều nhất`;
  if (!lightest) return { title, text: freeAdvice(day) };
  const free = longestFreeHalf(lightest)?.phrase ?? `họp ${duration(lightest.minutes)}`;
  return { title, text: `${lightest.name} nhẹ hơn, ${free}.` };
}

function describeDay(day: Day, ranking: Ranking, when: string): Wording {
  if (day.minutes === 0) {
    const text = day.events.length === 0 ? "Cả ngày trống." : freeAdvice(day);
    return { title: `${day.name} không có họp`, text };
  }
  if (day === ranking.busiest) return describeBusiest(day, ranking, when);
  if (day === ranking.lightest) {
    return {
      title: `${day.name} ${ranking.hasEmptyDay ? "họp ít" : "nhẹ nhất"}`,
      text: freeAdvice(day),
    };
  }
  const crowdedFrom = crowdedAfternoon(day);
  if (crowdedFrom === null) {
    return { title: `${day.name} họp ${duration(day.minutes)}`, text: freeAdvice(day) };
  }
  return {
    title: `${day.name} họp dồn buổi chiều`,
    text: `Việc cần tập trung thì làm trước ${clockOf(crowdedFrom)}.`,
  };
}

export type DayAhead = Wording & {
  readonly date: LocalDate;
  readonly short: string;
  readonly amount: string;
  readonly label: string;
  /** Bar height, 0 to 1. */
  readonly share: number;
};

export type DaysAhead = {
  readonly days: readonly DayAhead[];
  /** The day with the most meetings, shown first. */
  readonly firstDate: LocalDate | null;
};

const describeUnread = (name: string) => ({
  amount: "Chưa rõ",
  label: `${name}, chưa rõ giờ họp`,
  share: 0,
  title: `${name} chưa rõ giờ họp`,
  text: "App chưa đọc được lịch của ngày này.",
});

const NO_HOURS = "0\u00a0giờ";

function describeAmount({ name, events, minutes }: Day): Pick<DayAhead, "amount" | "label"> {
  if (minutes === 0) {
    return { amount: events.length === 0 ? "Trống" : NO_HOURS, label: `${name}, không có họp` };
  }
  const amount = duration(minutes);
  return { amount, label: `${name}, họp ${amount}` };
}

/** What is still known of a day while a work calendar was never read. */
function describeAtLeast({ name, minutes }: Day): Wording & Pick<DayAhead, "amount" | "label"> {
  if (minutes === 0) return { ...describeUnread(name), text: FREE_UNKNOWN };
  const amount = duration(minutes);
  return {
    amount,
    label: `${name}, họp ít nhất ${amount}`,
    title: `${name} họp ít nhất ${amount}`,
    text: FREE_UNKNOWN,
  };
}

/** The meetings of a day without its free time, while only a personal calendar was never read. */
function describeMeetings(day: Day, ranking: Ranking, when: string) {
  const { amount, label } = describeAmount(day);
  return {
    amount: day.minutes === 0 ? NO_HOURS : amount,
    label,
    title: describeDay(day, ranking, when).title,
    text: FREE_UNKNOWN,
  };
}

/** The next five weekdays, or null when the calendars cannot say. */
export function readDaysAhead(health: Health): DaysAhead | null {
  const events = readEvents(health);
  if (!events) return null;
  const dates = nextWeekdays(health.today);
  const days = readDays(health, events, dates);
  const ranking = days.length === dates.length ? rank(days) : UNRANKED;
  const most = Math.max(0, ...days.map(({ minutes }) => minutes));
  const nextMonday = addDays(mondayOf(health.today), 7);
  const missing = neverRead(readSchedule(health), health);
  const describe = (day: Day) => {
    const when = day.date >= nextMonday ? " tuần sau" : "";
    if (missing.has("work")) return describeAtLeast(day);
    if (missing.size > 0) return describeMeetings(day, ranking, when);
    return { ...describeAmount(day), ...describeDay(day, ranking, when) };
  };
  return {
    days: dates.map((date) => {
      const day = days.find((known) => known.date === date);
      const shown = { date, short: shortWeekday(date) };
      if (!day) return { ...shown, ...describeUnread(weekdayName(date)) };
      return {
        ...shown,
        ...describe(day),
        share: day.minutes / Math.max(FULL_BAR_MINUTES, most),
      };
    }),
    firstDate: days.find(({ minutes }) => minutes === most)?.date ?? dates[0] ?? null,
  };
}

/** After a short night, the first coming weekday with a whole half day free. */
export function readHardTaskHint(health: Health): Wording | null {
  const events = readEvents(health);
  // A calendar that could not be read may hold meetings in the half day this would suggest.
  const isSure = readSchedule(health).problems.length === 0;
  if (!events || !isSure || !sleptLittle(health)) return null;
  // A weekday without any meeting may be a day off.
  const days = readDays(health, events, nextWeekdays(health.today)).filter(
    ({ minutes }) => minutes > 0,
  );
  for (const day of days) {
    const half = longestFreeHalf(day)?.wholeHalf;
    if (!half) continue;
    const nights = (Date.parse(day.date) - Date.parse(health.today)) / 86_400_000;
    const count = NIGHT_COUNTS[nights] ?? nights;
    return {
      title: `Để việc khó cho ${half.toLowerCase()} ${day.name}`,
      text: `Đêm qua bạn ngủ ít. ${half} ${day.name} trống, và còn ${count} đêm để ngủ bù.`,
    };
  }
  return null;
}

export type MeetingWeek = {
  readonly title: string;
  readonly minutes: string;
  readonly fill: number;
  readonly usual: { readonly minutes: string; readonly at: number } | null;
  /** Why there is no usual amount to compare with. */
  readonly note: string | null;
};

function minutesInWeek(events: Events, monday: LocalDate): number {
  return datesEndingOn(addDays(monday, 6), 7).reduce(
    (sum, date) => sum + meetingMinutes(events.get(date) ?? []),
    0,
  );
}

function weekTitle(minutes: number, usual: number | null, isMissingWork: boolean): string {
  if (isMissingWork) return `Tuần này họp ít nhất ${duration(minutes)}`;
  if (usual === null) return `Tuần này họp ${duration(minutes)}`;
  const difference = minutes - usual;
  if (Math.abs(difference) < SAME_WEEK_MINUTES) return "Tuần này họp như mọi khi";
  const direction = difference > 0 ? "nhiều hơn" : "ít hơn";
  return `Tuần này họp ${direction} ${duration(Math.abs(difference))}`;
}

function weekNote(usual: number | null, isMissingWork: boolean): string | null {
  if (isMissingWork) return "Có lịch chưa đọc được, nên chưa so được với mọi khi.";
  return usual === null ? "Cần đủ bốn tuần trước đó để biết mức quen của bạn." : null;
}

function weekBar(minutes: number, usual: number | null): Pick<MeetingWeek, "fill" | "usual"> {
  const full = Math.max(minutes, usual ?? 0) / WEEK_BAR_FILL;
  return {
    fill: minutes / full,
    usual: usual === null ? null : { minutes: duration(usual), at: usual / full },
  };
}

/**
 * This whole week, including meetings still to come, against the four weeks before it. Null when the
 * calendars were not read as far as Friday.
 */
export function readMeetingWeek(health: Health): MeetingWeek | null {
  const history = readHistory(health);
  if (!history) return null;
  const monday = mondayOf(health.today);
  if (!isCovered(readSchedule(health), addDays(monday, 4))) return null;
  const minutes = minutesInWeek(history.events, monday);
  const hasUsual = mondayOf(history.firstDate) <= addDays(monday, -7 * USUAL_WEEKS);
  const earlier = Array.from({ length: USUAL_WEEKS }, (_, index) =>
    minutesInWeek(history.events, addDays(monday, -7 * (index + 1))),
  );
  const isMissingWork = neverRead(readSchedule(health), health).has("work");
  const usual = hasUsual && !isMissingWork ? (median(earlier) ?? 0) : null;
  if (minutes === 0 && !usual) return null;
  return {
    title: weekTitle(minutes, usual, isMissingWork),
    minutes: duration(minutes),
    note: weekNote(usual, isMissingWork),
    ...weekBar(minutes, usual),
  };
}

type SleepGroup = { readonly time: string; readonly share: number };

export type MeetingSleep = {
  readonly title: string;
  readonly note: string;
  readonly heavy: SleepGroup;
  readonly other: SleepGroup;
};

function sleepTitle(difference: number): string {
  if (Math.abs(difference) < SAME_SLEEP_MINUTES) return "Trước ngày họp nhiều, ngủ như mọi khi";
  return `Trước ngày họp nhiều, ngủ ${difference < 0 ? "ít" : "nhiều"} hơn`;
}

function nightMinutes(health: Health, date: LocalDate): number | null {
  const night = health.nightOn(date);
  return !night || night.provisional ? null : night.minutesAsleep;
}

/** Sleep of the night that ended on a heavy meeting day, against the other nights. */
export function readMeetingSleep(health: Health): MeetingSleep | null {
  const history = readHistory(health);
  if (!history) return null;
  const nights = datesEndingOn(health.today, COMPARED_NIGHTS)
    .filter((date) => date >= history.firstDate)
    .flatMap((date) => {
      const minutes = nightMinutes(health, date);
      const isHeavy = meetingMinutes(history.events.get(date) ?? []) > HEAVY_DAY_MINUTES;
      return minutes === null ? [] : [{ isHeavy, minutes }];
    });
  const group = (heavy: boolean) =>
    nights.filter(({ isHeavy }) => isHeavy === heavy).map(({ minutes }) => minutes);
  const heavy = group(true);
  const other = group(false);
  if (Math.min(heavy.length, other.length) < NIGHTS_PER_GROUP) return null;
  const heavyMinutes = Math.round(average(heavy) ?? 0);
  const otherMinutes = Math.round(average(other) ?? 0);
  const full = Math.max(health.snapshot.settings.targetMinutes, heavyMinutes, otherMinutes);
  return {
    title: sleepTitle(heavyMinutes - otherMinutes),
    note: `${heavy.length} ngày họp trên 3 giờ, so với ${other.length} ngày khác.`,
    heavy: { time: duration(heavyMinutes), share: heavyMinutes / full },
    other: { time: duration(otherMinutes), share: otherMinutes / full },
  };
}
