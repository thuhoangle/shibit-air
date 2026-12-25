import type { LocalDate, Stamp } from "./time.ts";

export type SleepSession = {
  readonly id: string;
  readonly start: Stamp;
  readonly end: Stamp;
  /** Null when the source gave neither a usable summary nor stages. */
  readonly minutesAsleep: number | null;
  /** False while Google is still working out the stages; null when it did not say. */
  readonly processed: boolean | null;
};

export type Workout = {
  readonly id: string;
  readonly type: string;
  readonly start: Stamp;
  readonly end: Stamp;
};

export type DailyValue = { readonly date: LocalDate; readonly value: number };

export type Measure = "restingHeartRate" | "hrv" | "breathingRate" | "sleepTemperature";

export const MEASURES: readonly Measure[] = [
  "restingHeartRate",
  "hrv",
  "breathingRate",
  "sleepTemperature",
];
