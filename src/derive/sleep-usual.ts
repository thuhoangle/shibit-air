import {
  type DailyValue,
  type LocalDate,
  type SleepBlock,
  type Stamp,
  RANGE_DEFAULTS,
  localMinuteOfDay,
  usualRange,
} from "tinh-toan";
import { MINUTE_MS, addDays } from "tinh-toan/time.ts";
import { type Health, median } from "#app/derive/health.ts";
import type { NightDetail, StageName } from "#shared/snapshot.ts";

export const MINIMUM_NIGHTS = 14;
export const COMPARED_NIGHTS = 30;
export const NOON = 720;

/** Counts from noon, so 23:30 and 0:30 are an hour apart. */
export const sinceNoon = (stamp: Stamp): number => (localMinuteOfDay(stamp) + NOON) % 1440;

function usualMinute(stamps: readonly (Stamp | null)[]): number | null {
  const known = stamps.flatMap((stamp) => (stamp ? [sinceNoon(stamp)] : []));
  return known.length < MINIMUM_NIGHTS ? null : median(known);
}

export type Usual = { readonly low: number; readonly middle: number; readonly high: number };

const isCompared = ({ today }: Health, date: LocalDate): boolean =>
  date < today && date >= addDays(today, -COMPARED_NIGHTS);

/** Nights before last night that Google has finished working on. */
export function settledNights(health: Health): SleepBlock[] {
  return health.nights.filter(({ date, provisional }) => isCompared(health, date) && !provisional);
}

export function settledDetails(health: Health): NightDetail[] {
  return health.snapshot.nightDetails.filter(
    ({ date }) => isCompared(health, date) && health.nightOn(date)?.provisional !== true,
  );
}

/** The usual band of the nights before `date`, or null while there are fewer than 14 of them. */
export function usualOf(
  values: readonly DailyValue[],
  date: LocalDate,
  minimumHalfWidth: number,
): Usual | null {
  const range = usualRange("hrv", values, date, {
    minimumHalfWidth: { ...RANGE_DEFAULTS.minimumHalfWidth, hrv: minimumHalfWidth },
  });
  if (range.status !== "ok") return null;
  return { low: range.low, middle: (range.low + range.high) / 2, high: range.high };
}

const STAGE_HALF_WIDTH = 10;

export function usualStage(health: Health, name: StageName): Usual | null {
  const values = settledDetails(health).flatMap(({ date, stageMinutes }) =>
    stageMinutes ? [{ date, value: stageMinutes[name] }] : [],
  );
  return usualOf(values, health.today, STAGE_HALF_WIDTH);
}

/** Minutes after noon, so times on both sides of midnight can be compared. */
export function usualBedtimeMinute(health: Health): number | null {
  return usualMinute(settledNights(health).map(({ start }) => start));
}

export function usualLowestMinute(health: Health): number | null {
  return usualMinute(settledDetails(health).map(({ lowestHeartRateAt }) => lowestHeartRateAt));
}

/** Minutes after local midnight of the wake date; negative before it. */
export function minuteOn(date: LocalDate, { at, offsetMinutes }: Stamp): number {
  return (at - Date.parse(`${date}T00:00:00Z`)) / MINUTE_MS + offsetMinutes;
}
