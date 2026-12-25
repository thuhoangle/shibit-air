import { type LocalDate, type Stamp, localMinuteOfDay } from "tinh-toan";
import { type Health, median } from "#app/derive/health.ts";
import { clockOf, clockTime, spokenDuration } from "#shared/format.ts";

const MINIMUM_NIGHTS = 14;
const COMPARED_NIGHTS = 30;
const NOON = 720;

/** Differences smaller than these happen most nights and are not worth a line. */
const WORTH_SAYING = { bedtime: 15, awake: 5, lowestHeartRate: 30 };

export type Difference = { readonly time: string; readonly title: string; readonly usual: string };

export type LastNight =
  | { readonly status: "no-night" }
  | { readonly status: "not-enough-data"; readonly have: number; readonly need: number }
  | { readonly status: "ok"; readonly differences: readonly Difference[] };

/** Counts from noon, so 23:30 and 0:30 are an hour apart. */
const sinceNoon = (stamp: Stamp): number => (localMinuteOfDay(stamp) + NOON) % 1440;

function usualMinute(stamps: readonly (Stamp | null | undefined)[]): number | null {
  const known = stamps.flatMap((stamp) => (stamp ? [sinceNoon(stamp)] : []));
  return known.length < MINIMUM_NIGHTS ? null : median(known);
}

type Timing = { readonly stamp: Stamp; readonly usual: number; readonly least: number };

function timingDifference(
  { stamp, usual, least }: Timing,
  title: (isLate: boolean, by: string) => string,
): Difference[] {
  const minutes = Math.round(sinceNoon(stamp) - usual);
  if (Math.abs(minutes) < least) return [];
  return [
    {
      time: clockTime(stamp),
      title: title(minutes > 0, spokenDuration(Math.abs(minutes))),
      usual: `Thường ${clockOf(usual + NOON)}`,
    },
  ];
}

function awakeDifference({ snapshot }: Health, date: LocalDate): Difference[] {
  const awake = snapshot.nightDetails.find((detail) => detail.date === date)?.longestAwake;
  const before = snapshot.nightDetails.filter((detail) => detail.date < date);
  if (!awake || before.length < MINIMUM_NIGHTS) return [];
  const usual = median(before.map((detail) => detail.longestAwake?.minutes ?? 0)) ?? 0;
  if (awake.minutes - usual < WORTH_SAYING.awake) return [];
  const isUsuallyUnbroken = usual < WORTH_SAYING.awake;
  return [
    {
      time: clockTime(awake.start),
      title: `Tỉnh ${spokenDuration(awake.minutes)}`,
      usual: isUsuallyUnbroken
        ? "Thường ngủ liền một mạch"
        : `Thường tỉnh ${spokenDuration(usual)}`,
    },
  ];
}

function lowestHeartRateDifference({ snapshot }: Health, date: LocalDate): Difference[] {
  const stampOn = new Map(
    snapshot.nightDetails.map((detail) => [detail.date, detail.lowestHeartRateAt]),
  );
  const stamp = stampOn.get(date);
  const usual = usualMinute([...stampOn].filter(([day]) => day < date).map(([, at]) => at));
  if (!stamp || usual === null) return [];
  return timingDifference(
    { stamp, usual, least: WORTH_SAYING.lowestHeartRate },
    (isLate, by) => `Tim chậm nhất, ${isLate ? "trễ" : "sớm"} ${by}`,
  );
}

/** What was unlike the user's usual nights, in the order it happened. */
export function readLastNight(health: Health): LastNight {
  const { today, nights, nightOn } = health;
  const night = nightOn(today);
  if (!night) return { status: "no-night" };
  const before = nights.filter(({ date }) => date < today).slice(-COMPARED_NIGHTS);
  const usualBedtime = usualMinute(before.map(({ start }) => start));
  if (usualBedtime === null) {
    return { status: "not-enough-data", have: before.length, need: MINIMUM_NIGHTS };
  }
  const bedtime = timingDifference(
    { stamp: night.start, usual: usualBedtime, least: WORTH_SAYING.bedtime },
    (isLate, by) => `Đi ngủ ${isLate ? "muộn" : "sớm"} ${by}`,
  );
  const duringNight = [
    ...awakeDifference(health, today),
    ...lowestHeartRateDifference(health, today),
  ];
  return { status: "ok", differences: [...bedtime, ...duringNight] };
}
