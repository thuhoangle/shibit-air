import { localDate, localMinuteOfDay } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { type Health, median } from "#app/derive/health.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import { STEP_GOAL } from "#app/derive/today.ts";
import type { HourlySteps } from "#shared/snapshot.ts";
import { clockOf, duration, wholeNumber } from "#shared/format.ts";

const STEPS_PER_MINUTE = 100;
const USUAL_DAYS = 28;
const MINIMUM_USUAL_DAYS = 7;
const SAME_PACE_STEPS = 100;
/** A sync this soon after the last recorded hour still counts as up to date. */
const SYNC_TOLERANCE_MINUTES = 60;
const FIRST_HOUR = 6;
const LAST_HOUR = 22;
/** Steps may pass the goal by this much before the chart is rescaled. */
const HEADROOM = 1.05;

export type ChartPoint = { readonly minute: number; readonly steps: number };

export type StepHour = {
  readonly hour: number;
  /** Where its steps are counted up to, in minutes after midnight. */
  readonly until: number;
  readonly total: number;
  readonly head: string;
  readonly text: string;
  readonly label: string;
};

export type StepChart = {
  readonly from: number;
  readonly to: number;
  /** Value at the top of the drawing. */
  readonly top: number;
  readonly trail: readonly ChartPoint[];
  readonly usual: readonly ChartPoint[] | null;
  readonly hours: readonly StepHour[];
  readonly summary: { readonly head: string; readonly text: string };
};

export type StepDay = {
  readonly asOf: string | null;
  readonly sentence: Sentence;
  readonly chart: StepChart | null;
  /** Says why there is no chart. */
  readonly note: string | null;
};

const hasRecords = ({ hours }: HourlySteps) => hours.some((steps) => steps !== null);

/** Steps so far at the start of each hour, so entry 24 is the whole day. */
function runningTotals(hours: HourlySteps["hours"]): number[] {
  const totals = [0];
  for (let hour = 0; hour < 24; hour += 1) totals.push((totals[hour] ?? 0) + (hours[hour] ?? 0));
  return totals;
}

function usualTotals({ snapshot, today }: Health): { totals: number[] | null; days: number } {
  const first = addDays(today, -USUAL_DAYS);
  const days = (snapshot.hourlySteps ?? [])
    .filter(({ date, hours }) => date >= first && date < today && !hours.includes(null))
    .map(({ hours }) => runningTotals(hours))
    .filter((totals) => (totals[24] ?? 0) > 0);
  if (days.length < MINIMUM_USUAL_DAYS) return { totals: null, days: days.length };
  const totals = Array.from(
    { length: 25 },
    (_, hour) => median(days.map((day) => day[hour] ?? 0)) ?? 0,
  );
  return { totals, days: days.length };
}

function totalAt(totals: readonly number[], minute: number): number {
  const hour = Math.min(23, Math.floor(minute / 60));
  const start = totals[hour] ?? 0;
  return start + (((totals[hour + 1] ?? start) - start) * (minute - hour * 60)) / 60;
}

function syncedMinute({ snapshot, today, zone }: Health): number | null {
  const { healthConnection: health } = snapshot;
  if (health.status === "never-connected" || health.lastSyncAt === null) return null;
  const stamp = zone.stampAt(health.lastSyncAt);
  return localDate(stamp) === today ? localMinuteOfDay(stamp) : null;
}

/** The last sync, unless the recorded hours stop well before it. */
function countedUntil(lastHour: number, synced: number | null): number {
  const hourEnd = (lastHour + 1) * 60;
  if (synced === null) return hourEnd;
  return synced >= lastHour * 60 && synced < hourEnd + SYNC_TOLERANCE_MINUTES ? synced : hourEnd;
}

function comparePace(steps: number, usual: readonly number[] | null, minute: number, days: number) {
  if (!usual) {
    return {
      head: "Chưa đủ ngày để so với mọi khi",
      text: `Cần ${MINIMUM_USUAL_DAYS} ngày, mới có ${days}. Chạm để xem từng giờ.`,
    };
  }
  const difference = Math.round(steps - totalAt(usual, minute));
  const amount = wholeNumber(Math.abs(difference));
  const direction = difference < 0 ? "Chậm" : "Nhanh";
  return {
    head:
      Math.abs(difference) < SAME_PACE_STEPS
        ? "Đúng nhịp mọi khi"
        : `${direction} hơn mọi khi ${amount} bước`,
    text: "Đường chấm là nhịp thường ngày. Chạm để xem từng giờ.",
  };
}

function describeHour(steps: number | null, hour: number, until: number, total: number): StepHour {
  const name = clockOf(hour * 60);
  const walked = steps === 0 ? "không có bước nào" : `đi ${wholeNumber(steps ?? 0)} bước`;
  const what = steps === null ? "chưa có số" : walked;
  return {
    hour,
    until,
    total,
    head: `${name}, ${what}`,
    text: `Tới ${clockOf(until)} được ${wholeNumber(total)} bước.`,
    label: `${hour} giờ, ${what}`,
  };
}

function readChart(health: Health, { hours }: HourlySteps): StepChart {
  const lastHour = hours.findLastIndex((steps) => steps !== null);
  const until = countedUntil(lastHour, syncedMinute(health));
  const totals = runningTotals(hours);
  const total = totals[24] ?? 0;
  const { totals: usual, days } = usualTotals(health);
  const firstHour = Math.min(FIRST_HOUR, lastHour);
  const endHour = until > LAST_HOUR * 60 ? 24 : LAST_HOUR;
  const boundary = (hour: number) => (hour === lastHour ? until : (hour + 1) * 60);
  const shownHours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
  const stepHours = shownHours.map((hour) =>
    describeHour(hours[hour] ?? null, hour, boundary(hour), totals[hour + 1] ?? total),
  );
  const usualPoints = usual
    ? usual.map((steps, hour) => ({ minute: hour * 60, steps })).slice(firstHour, endHour + 1)
    : null;
  const peak = Math.max(total, ...(usualPoints ?? []).map(({ steps }) => steps));
  return {
    from: firstHour * 60,
    to: endHour * 60,
    top: peak <= STEP_GOAL * HEADROOM ? STEP_GOAL : peak,
    trail: [
      { minute: firstHour * 60, steps: totals[firstHour] ?? 0 },
      ...stepHours.map((hour) => ({ minute: hour.until, steps: hour.total })),
    ],
    usual: usualPoints,
    hours: stepHours,
    summary: comparePace(total, usual, until, days),
  };
}

const pill = (text: string) => ({ pill: text, tone: "screen" }) as const;

function walkingTime(steps: number): string {
  return `chừng ${duration(Math.max(1, steps / STEPS_PER_MINUTE))} đi bộ`;
}

function stepSentence(steps: number | null): Sentence {
  if (steps === null) return ["Chưa có số bước hôm nay."];
  if (steps === 0) {
    const goal = pill(`${wholeNumber(STEP_GOAL)} bước`);
    return ["Hôm nay chưa có bước nào. Đủ là ", goal, `, ${walkingTime(STEP_GOAL)}.`];
  }
  const walked = pill(`${wholeNumber(steps)} bước`);
  if (steps >= STEP_GOAL) return ["Bạn đi ", walked, ", đủ cho hôm nay rồi."];
  const left = STEP_GOAL - Math.round(steps);
  return [
    "Bạn đi ",
    walked,
    ". Thêm ",
    pill(wholeNumber(left)),
    ` nữa là đủ, ${walkingTime(left)}.`,
  ];
}

function missingNote({ snapshot }: Health, steps: number | null): string | null {
  if (steps !== null) return "Chưa có số bước theo từng giờ nên chưa vẽ được nhịp trong ngày.";
  if (snapshot.healthConnection.status !== "ok") return null;
  return "Mở app Google Health để vòng gửi số.";
}

function stepsToday({ snapshot, today }: Health, hourly: HourlySteps | undefined): number | null {
  if (hourly) return runningTotals(hourly.hours)[24] ?? 0;
  return snapshot.steps.find(({ date }) => date === today)?.value ?? null;
}

export function readSteps(health: Health): StepDay {
  const { snapshot, today } = health;
  const hourly = snapshot.hourlySteps?.find((day) => day.date === today && hasRecords(day));
  const steps = stepsToday(health, hourly);
  const synced = steps === null ? null : syncedMinute(health);
  return {
    asOf: synced === null ? null : `Đến ${clockOf(synced)}`,
    sentence: stepSentence(steps),
    chart: hourly ? readChart(health, hourly) : null,
    note: hourly ? null : missingNote(health, steps),
  };
}
