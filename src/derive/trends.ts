import type { Comparison, LocalDate, Position, UsualRange } from "tinh-toan";
import { compareToUsual, usualRange } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { compareBeforePeriod } from "#app/derive/cycle-effect.ts";
import { type Health, average, datesEndingOn } from "#app/derive/health.ts";
import { compareLateNights, followsLateWorkout } from "#app/derive/late-nights.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import {
  type HeartMeasure,
  type Judged,
  type Printed,
  compareSleep,
  printSleep,
  printVital,
  usualSleep,
} from "#app/derive/vitals.ts";
import { duration, shortDate, weekdayName } from "#shared/format.ts";

export const TREND_METRICS = ["hrv", "resting", "duration"] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

const PARAMETER = "chi-so";
const SLUGS: Record<TrendMetric, string> = {
  hrv: "hrv",
  resting: "tim-nghi",
  duration: "gio-ngu",
};

export function trendSearch(metric: TrendMetric): string {
  return `?${PARAMETER}=${SLUGS[metric]}`;
}

export function toTrendMetric(search: URLSearchParams): TrendMetric {
  const slug = search.get(PARAMETER);
  return TREND_METRICS.find((metric) => SLUGS[metric] === slug) ?? "hrv";
}

const NIGHTS = 14;
const WEEK = 7;
const MINIMUM_PER_WEEK = 4;
const MINIMUM_FOR_AVERAGE = 4;
const SAME_SLEEP_MINUTES = 5;
const MINIMUM_CYCLE_BEATS = 1;

export const CHART = { width: 342, height: 150, top: 6, bottom: 144 } as const;

type NightValue = {
  readonly date: LocalDate;
  readonly value: number;
  readonly provisional: boolean;
};

type JudgedNight = NightValue & {
  /** Against the nights before this one; null when it cannot be judged. */
  readonly position: Position | null;
  /** The value with its unit. */
  readonly text: string;
};

type Metric = {
  readonly name: string;
  readonly inSentence: string;
  readonly lead: string;
  readonly read: (health: Health) => readonly NightValue[];
  readonly usual: (values: readonly NightValue[], date: LocalDate) => UsualRange;
  readonly compare: (values: readonly NightValue[], date: LocalDate) => Comparison;
  readonly format: (value: number) => string;
  readonly print: (judged: Judged) => Printed;
  /** A change below `steadyBelow` reads as steady. Null leaves the comparison out. */
  readonly weekly: { readonly steadyBelow: number; readonly unit: string } | null;
  /** Room above and below the drawn values, in the metric's own unit. */
  readonly margin: number;
};

const heartValues =
  (measure: HeartMeasure) =>
  ({ snapshot }: Health): NightValue[] =>
    snapshot.daily[measure]
      .filter(({ value }) => Number.isFinite(value))
      .map(({ date, value }) => ({ date, value, provisional: false }));

const printWithUnit =
  (measure: HeartMeasure, unit: string) =>
  (judged: Judged): Printed => {
    const { value, band } = printVital(measure, judged);
    return { value: `${value} ${unit}`, band: `${band} ${unit}` };
  };

const METRICS: Record<TrendMetric, Metric> = {
  hrv: {
    name: "HRV",
    inSentence: "HRV",
    lead: "HRV thường ",
    read: heartValues("hrv"),
    usual: (values, date) => usualRange("hrv", values, date),
    compare: (values, date) => compareToUsual("hrv", values, date),
    format: (value) => `${Math.round(value)} ms`,
    print: printWithUnit("hrv", "ms"),
    weekly: { steadyBelow: 3, unit: "ms" },
    margin: 3,
  },
  resting: {
    name: "Tim nghỉ",
    inSentence: "tim nghỉ",
    lead: "Tim nghỉ thường ",
    read: heartValues("restingHeartRate"),
    usual: (values, date) => usualRange("restingHeartRate", values, date),
    compare: (values, date) => compareToUsual("restingHeartRate", values, date),
    format: (value) => `${Math.round(value)} bpm`,
    print: printWithUnit("restingHeartRate", "bpm"),
    weekly: { steadyBelow: 2, unit: "nhịp" },
    margin: 2,
  },
  duration: {
    name: "Giờ ngủ",
    inSentence: "giờ ngủ",
    lead: "Thường ngủ ",
    read: ({ nights }) =>
      nights.flatMap(({ date, minutesAsleep, provisional }) =>
        minutesAsleep === null ? [] : [{ date, value: minutesAsleep, provisional }],
      ),
    usual: usualSleep,
    compare: compareSleep,
    format: duration,
    print: printSleep,
    weekly: null,
    margin: 18,
  },
};

export const TREND_TABS = TREND_METRICS.map((metric) => ({ metric, name: METRICS[metric].name }));

const SIDES: Record<Position, string> = {
  below: "dưới mức quen",
  within: "trong mức quen",
  above: "trên mức quen",
};

export type ChartNight = {
  readonly date: LocalDate;
  readonly x: number;
  readonly y: number;
  readonly outside: boolean;
  /** `Thứ Hai 14/12, 40 ms, tập muộn` */
  readonly label: string;
  /** The same, plus its place against the nights before it, which the dot shows by colour. */
  readonly spoken: string;
};

export type TrendChart = {
  readonly nights: readonly ChartNight[];
  readonly band: { readonly y: number; readonly height: number; readonly text: string } | null;
  readonly headline: string;
  /** Where the nights without a value would be, while the usual range is not known yet. */
  readonly waiting: readonly number[];
};

/** How far a metric is from having a usual range. */
export type TrendLearning = {
  readonly metric: TrendMetric;
  readonly name: string;
  /** The latest value with its unit. */
  readonly value: string | null;
  readonly have: number;
  readonly need: number;
  readonly progress: string;
};

export type TrendView = {
  readonly sentence: Sentence;
  readonly chart: TrendChart | null;
  readonly learning: TrendLearning | null;
};

type Scope = {
  readonly health: Health;
  readonly metric: Metric;
  readonly dates: readonly LocalDate[];
  /** Only nights that have a value, oldest first. */
  readonly shown: readonly JudgedNight[];
  readonly settled: readonly JudgedNight[];
  /** The band of the latest night, which is the one drawn. */
  readonly usual: UsualRange;
  readonly learning: TrendLearning | null;
};

const isSettled = ({ provisional }: NightValue): boolean => !provisional;

function judgeNights(metric: Metric, values: readonly NightValue[]) {
  const settled = values.filter(isSettled);
  return (night: NightValue): JudgedNight => {
    const comparison = night.provisional ? null : metric.compare(settled, night.date);
    return comparison?.status === "ok"
      ? { ...night, position: comparison.position, text: metric.print(comparison).value }
      : { ...night, position: null, text: metric.format(night.value) };
  };
}

const averageOf = (nights: readonly NightValue[]) => average(nights.map(({ value }) => value));

function weeklyChange({ metric, dates, settled }: Scope): string {
  if (metric.weekly === null) return "";
  const { steadyBelow, unit } = metric.weekly;
  const split = dates[NIGHTS - WEEK] ?? "";
  const thisWeek = settled.filter(({ date }) => date >= split);
  const weekBefore = settled.filter(({ date }) => date < split);
  if (Math.min(thisWeek.length, weekBefore.length) < MINIMUM_PER_WEEK) {
    return ", chưa đủ đêm để so hai tuần";
  }
  const change = (averageOf(thisWeek) ?? 0) - (averageOf(weekBefore) ?? 0);
  if (Math.abs(change) < steadyBelow) return ", hai tuần giữ đều";
  const direction = change > 0 ? "thêm" : "bớt";
  return `, tuần này ${direction} ${Math.round(Math.abs(change))} ${unit}`;
}

function nameOfNight(date: LocalDate, today: LocalDate): string {
  if (date === today) return "Đêm qua";
  return date === addDays(today, -1) ? "Đêm gần nhất" : `Đêm gần nhất, sáng ${shortDate(date)},`;
}

function trendSentence(scope: Scope, last: JudgedNight): Sentence {
  const { health, metric, shown, settled } = scope;
  const mean = averageOf(settled);
  const side = last.position && SIDES[last.position];
  const standing = last.provisional ? "tạm tính" : side;
  const lastNight: Sentence = [
    `${nameOfNight(last.date, health.today)} `,
    { pill: last.text, tone: "screen" },
    standing ? `, ${standing}.` : ".",
  ];
  if (mean === null || settled.length < MINIMUM_FOR_AVERAGE) {
    return [`Mới có ${shown.length} đêm có số ${metric.inSentence}. `, ...lastNight];
  }
  return [
    metric.lead,
    { pill: metric.format(mean), tone: "screen" },
    `${weeklyChange(scope)}. `,
    ...lastNight,
  ];
}

function headlineOf({ settled, learning }: Scope): string {
  if (learning) {
    return learning.have === learning.need
      ? "Đã đủ đêm, từ đêm sau có mức quen"
      : `${learning.progress} để biết mức quen`;
  }
  const judged = settled.filter(({ position }) => position !== null);
  if (judged.length === 0) return "Chưa có đêm nào so được với mức quen";
  const outside = judged.filter(({ position }) => position !== "within").length;
  const isPartial = judged.length < settled.length;
  if (outside > 0) {
    return `${outside} trên ${judged.length} đêm ${isPartial ? "so được " : ""}nằm ngoài mức quen`;
  }
  const among = isPartial ? `trong ${judged.length} đêm so được ` : "";
  return `Không đêm nào ${among}nằm ngoài mức quen`;
}

function scaleOf({ metric, shown, usual }: Scope): (value: number) => number {
  const drawn = shown.map(({ value }) => value);
  if (usual.status === "ok") drawn.push(usual.low, usual.high);
  const low = Math.min(...drawn) - metric.margin;
  const high = Math.max(...drawn) + metric.margin;
  return (value) => CHART.bottom - ((value - low) / (high - low)) * (CHART.bottom - CHART.top);
}

const nightX = (dates: readonly LocalDate[], date: LocalDate): number =>
  ((dates.indexOf(date) + 0.5) * CHART.width) / NIGHTS;

function chartNights(scope: Scope, toY: (value: number) => number): ChartNight[] {
  const { health, dates, shown } = scope;
  return shown.map((night) => {
    const side = night.position && SIDES[night.position];
    const label = [
      `${weekdayName(night.date)} ${shortDate(night.date)}`,
      night.text,
      ...(night.provisional ? ["tạm tính"] : []),
      ...(followsLateWorkout(health, night.date) ? ["tập muộn"] : []),
    ].join(", ");
    return {
      date: night.date,
      x: nightX(dates, night.date),
      y: toY(night.value),
      outside: night.position !== null && night.position !== "within",
      label,
      spoken: side ? `${label}, ${side}` : label,
    };
  });
}

/** Straight segments between neighbouring nights; a missing night breaks the line. */
export function linePath(nights: readonly Pick<ChartNight, "date" | "x" | "y">[]): string {
  let previous: LocalDate | undefined;
  let path = "";
  for (const { date, x, y } of nights) {
    const joins = previous !== undefined && addDays(previous, 1) === date;
    path += `${joins ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    previous = date;
  }
  return path;
}

function trendChart(scope: Scope, last: JudgedNight): TrendChart {
  const { metric, usual } = scope;
  const toY = scaleOf(scope);
  const nights = chartNights(scope, toY);
  const band =
    usual.status === "ok"
      ? {
          y: toY(usual.high),
          height: toY(usual.low) - toY(usual.high),
          text: metric.print({
            value: last.value,
            low: usual.low,
            high: usual.high,
            position: last.position ?? "within",
          }).band,
        }
      : null;
  const shownDates = new Set(nights.map(({ date }) => date));
  const missing = scope.dates.filter((date) => !shownDates.has(date));
  return {
    nights,
    band,
    headline: headlineOf(scope),
    waiting: band ? [] : missing.map((date) => nightX(scope.dates, date)),
  };
}

function readLearning(
  chosen: TrendMetric,
  settled: readonly NightValue[],
  usual: UsualRange,
  last: JudgedNight | undefined,
): TrendLearning | null {
  if (usual.status === "ok") return null;
  // What the night after the latest one will be compared with: the oldest nights drop out by then.
  const next = last ? METRICS[chosen].usual(settled, addDays(last.date, 1)) : usual;
  const have = next.status === "ok" ? usual.need : next.have;
  return {
    metric: chosen,
    name: METRICS[chosen].name,
    value: last?.text ?? null,
    have,
    need: usual.need,
    progress: `Đã có ${have} trên ${usual.need} đêm`,
  };
}

export function readTrend(health: Health, chosen: TrendMetric): TrendView {
  const metric = METRICS[chosen];
  const values = metric.read(health);
  const hasToday = values.some(({ date }) => date === health.today);
  const dates = datesEndingOn(hasToday ? health.today : addDays(health.today, -1), NIGHTS);
  const shown = values
    .filter(({ date }) => dates.includes(date))
    .map(judgeNights(metric, values))
    .toSorted((a, b) => a.date.localeCompare(b.date));
  const last = shown.at(-1);
  const finished = values.filter(isSettled);
  const usual = metric.usual(finished, last?.date ?? health.today);
  const learning = readLearning(chosen, finished, usual, last);
  if (!last) {
    return {
      sentence: [
        `Chưa có số ${metric.inSentence} trong ${NIGHTS} đêm gần đây. `,
        "Đeo vòng khi ngủ để có số.",
      ],
      chart: null,
      learning,
    };
  }
  const settled = shown.filter(isSettled);
  const scope = { health, metric, dates, shown, settled, usual, learning };
  return { sentence: trendSentence(scope, last), chart: trendChart(scope, last), learning };
}

export type LateNightsCard = {
  readonly title: string;
  readonly note: string;
  readonly late: string;
  readonly rest: string;
  readonly isShorter: boolean;
};

export function readLateNights(health: Health): LateNightsCard | null {
  const comparison = compareLateNights(health);
  if (comparison?.status !== "ok") return null;
  const { afterLateWorkout, otherNights, differenceMinutes } = comparison;
  const isShorter = differenceMinutes <= -SAME_SLEEP_MINUTES;
  const otherwise = differenceMinutes >= SAME_SLEEP_MINUTES ? "nhiều hơn" : "như đêm khác";
  return {
    title: `Đêm tập muộn thường ngủ ${isShorter ? "ít hơn" : otherwise}`,
    note:
      `${afterLateWorkout.nights} đêm tập xong sau 19:00, so với ${otherNights.nights} đêm khác. ` +
      "Có thể còn do nhiều điều khác.",
    late: duration(afterLateWorkout.averageMinutes),
    rest: duration(otherNights.averageMinutes),
    isShorter,
  };
}

export function readCycleNote({ snapshot }: Health): string | null {
  const effect = compareBeforePeriod(snapshot.daily.restingHeartRate, snapshot.periodStarts);
  if (effect.status !== "ok" || Math.abs(effect.difference) < MINIMUM_CYCLE_BEATS) return null;
  const direction = effect.difference > 0 ? "cao" : "thấp";
  const beats = Math.round(Math.abs(effect.difference));
  return `Trước kỳ, tim nghỉ của bạn thường ${direction} hơn ${beats} nhịp.`;
}
