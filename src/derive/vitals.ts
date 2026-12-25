import {
  type Comparison,
  type DailyValue,
  type EarlySignal,
  type LocalDate,
  type Measure,
  type UsualRange,
  RANGE_DEFAULTS,
  compareToUsual,
  earlySignal,
  usualRange,
} from "tinh-toan";
import type { Health } from "#app/derive/health.ts";
import { compactDuration } from "#shared/format.ts";

export type HeartMeasure = "restingHeartRate" | "hrv";

export function compareVital(
  { snapshot, today }: Health,
  measure: HeartMeasure,
  date: LocalDate = today,
): Comparison {
  return compareToUsual(measure, snapshot.daily[measure], date);
}

export function signalOn({ snapshot }: Health, date: LocalDate): EarlySignal {
  return earlySignal(snapshot.daily, date);
}

const SLEEP_RANGE = { minimumHalfWidth: { ...RANGE_DEFAULTS.minimumHalfWidth, hrv: 25 } };

/** The usual band for sleep length, by the same rule as the heart measures. */
export function usualSleep(minutes: readonly DailyValue[], date: LocalDate): UsualRange {
  return usualRange("hrv", minutes, date, SLEEP_RANGE);
}

export function compareSleep(minutes: readonly DailyValue[], date: LocalDate): Comparison {
  return compareToUsual("hrv", minutes, date, SLEEP_RANGE);
}

export type Judged = Pick<
  Extract<Comparison, { status: "ok" }>,
  "value" | "low" | "high" | "position"
>;
type Edges = readonly [low: number, high: number];
export type Printed = { readonly value: string; readonly band: string };

const DIGITS: Record<Measure, 0 | 1> = {
  restingHeartRate: 0,
  hrv: 0,
  breathingRate: 1,
  sleepTemperature: 1,
};

function isInside(value: number, [low, high]: Edges): boolean {
  return value >= low && value <= high;
}

/** To the nearest whole number, unless that would take in a value that is outside. */
function nearestEdges({ value, low, high, position }: Judged): Edges {
  const nearest: Edges = [Math.round(low), Math.round(high)];
  if (position === "within" || !isInside(value, nearest)) return nearest;
  return position === "below" ? [Math.ceil(low), nearest[1]] : [nearest[0], Math.floor(high)];
}

function inwardEdges({ low, high }: Judged, digits: number): Edges {
  const scale = 10 ** digits;
  return [Math.ceil(low * scale) / scale, Math.floor(high * scale) / scale];
}

const withComma = (value: number, digits: number) => value.toFixed(digits).replace(".", ",");

/** Adds digits while rounding makes a value outside the band look as if it were inside. */
function digitsToStayOutside(value: number, edges: Edges, fewest: number): number {
  if (isInside(value, edges)) return fewest;
  let digits = fewest;
  while (isInside(Number(value.toFixed(digits)), edges)) digits += 1;
  return digits;
}

export function printVital(measure: Measure, judged: Judged): Printed {
  const digits = DIGITS[measure];
  const edges = measure === "hrv" ? nearestEdges(judged) : inwardEdges(judged, digits);
  const { value, position } = judged;
  const isWithin = position === "within";
  return {
    value: withComma(value, isWithin ? digits : digitsToStayOutside(value, edges, digits)),
    band: edges.map((edge) => withComma(edge, digits)).join("–"),
  };
}

export function printSleep(judged: Judged): Printed {
  return {
    value: compactDuration(judged.value),
    band: nearestEdges(judged).map(compactDuration).join("–"),
  };
}
