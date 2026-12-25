import { addDays, requireAtLeast } from "./time.ts";
import type { LocalDate } from "./time.ts";
import { MEASURES } from "./types.ts";
import type { DailyValue, Measure } from "./types.ts";
import { compareToUsual } from "./usual-range.ts";
import type { RangeOptions } from "./usual-range.ts";

export type Observation = {
  readonly measure: Measure;
  readonly date: LocalDate;
  readonly value: number;
  readonly low: number;
  readonly high: number;
  readonly position: "below" | "above";
};

export type Streak = {
  readonly measure: Measure;
  readonly position: "below" | "above";
  /** Oldest first, ending on the judged date. */
  readonly days: Observation[];
};

type SignalDetails = {
  /** Every measure outside its usual range on the judged date. */
  readonly outside: Observation[];
  /** Measures with no value that day or too little history. */
  readonly notJudged: Measure[];
};

export type EarlySignal = SignalDetails &
  (
    | {
        readonly status: "different-from-usual";
        readonly severalTogether: boolean;
        readonly streaks: Streak[];
      }
    | { readonly status: "nothing-to-flag" }
    | { readonly status: "not-enough-data" }
  );

export type SignalOptions = {
  readonly minimumMeasures: number;
  readonly consecutiveDays: number;
  readonly range: Partial<RangeOptions>;
};

export const SIGNAL_DEFAULTS: SignalOptions = {
  minimumMeasures: 2,
  consecutiveDays: 3,
  range: {},
};

/**
 * Reports measures that differ from usual, as facts with no meaning attached.
 *
 * Each day is judged against the days before it. A day without a value ends a streak.
 */
export function earlySignal(
  history: Readonly<Partial<Record<Measure, readonly DailyValue[]>>>,
  date: LocalDate,
  overrides: Partial<SignalOptions> = {},
): EarlySignal {
  const options = { ...SIGNAL_DEFAULTS, ...overrides };
  requireAtLeast("minimumMeasures", options.minimumMeasures, 1);
  requireAtLeast("consecutiveDays", options.consecutiveDays, 1);

  const observe = (measure: Measure, day: LocalDate): Observation | null => {
    const result = compareToUsual(measure, history[measure] ?? [], day, options.range);
    if (result.status !== "ok" || result.position === "within") {
      return null;
    }
    const { value, low, high, position } = result;
    return { measure, date: day, value, low, high, position };
  };

  const streakEndingAt = (latest: Observation): Streak | null => {
    const days = [latest];
    while (days.length < options.consecutiveDays) {
      const earlier = observe(latest.measure, addDays(date, -days.length));
      if (earlier?.position !== latest.position) {
        return null;
      }
      days.unshift(earlier);
    }
    return { measure: latest.measure, position: latest.position, days };
  };

  const outside = MEASURES.map((measure) => observe(measure, date)).filter(
    (observation) => observation !== null,
  );
  const notJudged = MEASURES.filter(
    (measure) =>
      compareToUsual(measure, history[measure] ?? [], date, options.range).status !== "ok",
  );
  const streaks = outside.map(streakEndingAt).filter((streak) => streak !== null);
  const severalTogether = outside.length >= options.minimumMeasures;
  if (severalTogether || streaks.length > 0) {
    return { status: "different-from-usual", severalTogether, streaks, outside, notJudged };
  }
  const judged = MEASURES.length - notJudged.length;
  const status = judged < options.minimumMeasures ? "not-enough-data" : "nothing-to-flag";
  return { status, outside, notJudged };
}
