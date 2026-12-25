import {
  type Comparison,
  type DailyValue,
  type EarlySignal,
  type LocalDate,
  type UsualRange,
  RANGE_DEFAULTS,
  compareToUsual,
  earlySignal,
  usualRange,
} from "tinh-toan";
import type { Health } from "#app/derive/health.ts";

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

/** The usual band for sleep length, by the same rule as the heart measures. */
export function usualSleep(minutes: readonly DailyValue[], date: LocalDate): UsualRange {
  const minimumHalfWidth = { ...RANGE_DEFAULTS.minimumHalfWidth, hrv: 25 };
  return usualRange("hrv", minutes, date, { minimumHalfWidth });
}

/** Whole numbers that lie inside the band, so `55–60` never includes a value that is outside. */
export function wholeBand(measure: HeartMeasure, low: number, high: number): string {
  return measure === "restingHeartRate"
    ? `${Math.ceil(low)}–${Math.floor(high)}`
    : `${Math.round(low)}–${Math.round(high)}`;
}
