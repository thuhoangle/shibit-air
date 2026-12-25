import { addDays, requireAtLeast } from "./time.ts";
import type { LocalDate } from "./time.ts";
import type { DailyValue, Measure } from "./types.ts";

export type UsualRange =
  | { readonly status: "ok"; readonly low: number; readonly high: number; readonly days: number }
  | { readonly status: "not-enough-data"; readonly have: number; readonly need: number };

export type Position = "below" | "within" | "above";

export type Comparison =
  | {
      readonly status: "ok";
      readonly value: number;
      readonly low: number;
      readonly high: number;
      readonly position: Position;
    }
  | { readonly status: "no-value" }
  | { readonly status: "not-enough-data"; readonly have: number; readonly need: number };

export type RangeOptions = {
  readonly lookbackDays: number;
  readonly minimumDays: number;
  readonly spreadMultiplier: number;
  /** Smallest distance from the middle to either edge, in the measure's own unit. */
  readonly minimumHalfWidth: Readonly<Record<Measure, number>>;
};

export const RANGE_DEFAULTS: RangeOptions = {
  lookbackDays: 30,
  minimumDays: 14,
  spreadMultiplier: 2,
  minimumHalfWidth: {
    restingHeartRate: 2,
    hrv: 3,
    breathingRate: 0.5,
    sleepTemperature: 0.3,
  },
};

/** Makes the median absolute deviation comparable to a standard deviation. */
const MAD_TO_STANDARD_DEVIATION = 1.4826;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? Number.NaN;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? Number.NaN) + upper) / 2;
}

function valuesByDate(values: readonly DailyValue[]): Map<LocalDate, number> {
  const usable = values.filter(({ value }) => Number.isFinite(value));
  return new Map(usable.map(({ date, value }) => [date, value]));
}

/** The user's own low-high band from the days before `date`, never including `date`. */
export function usualRange(
  measure: Measure,
  values: readonly DailyValue[],
  date: LocalDate,
  overrides: Partial<RangeOptions> = {},
): UsualRange {
  const options = { ...RANGE_DEFAULTS, ...overrides };
  requireAtLeast("minimumDays", options.minimumDays, 1);
  const firstDate = addDays(date, -options.lookbackDays);
  const history: number[] = [];
  for (const [day, value] of valuesByDate(values)) {
    if (day >= firstDate && day < date) {
      history.push(value);
    }
  }
  if (history.length < options.minimumDays) {
    return { status: "not-enough-data", have: history.length, need: options.minimumDays };
  }
  const middle = median(history);
  const deviation = median(history.map((value) => Math.abs(value - middle)));
  const halfWidth = Math.max(
    options.spreadMultiplier * MAD_TO_STANDARD_DEVIATION * deviation,
    options.minimumHalfWidth[measure],
  );
  return {
    status: "ok",
    low: middle - halfWidth,
    high: middle + halfWidth,
    days: history.length,
  };
}

/** Absorbs floating-point error, such as 34.2 - 0.3 giving slightly more than 33.9. */
const EDGE_TOLERANCE = 1e-9;

/** Places the value of `date` against the band; a value on the edge counts as within. */
export function compareToUsual(
  measure: Measure,
  values: readonly DailyValue[],
  date: LocalDate,
  overrides: Partial<RangeOptions> = {},
): Comparison {
  const value = valuesByDate(values).get(date);
  if (value === undefined) {
    return { status: "no-value" };
  }
  const range = usualRange(measure, values, date, overrides);
  if (range.status !== "ok") {
    return range;
  }
  const { low, high } = range;
  const outside = value < low ? "below" : "above";
  const position =
    value >= low - EDGE_TOLERANCE && value <= high + EDGE_TOLERANCE ? "within" : outside;
  return { status: "ok", value, low, high, position };
}
