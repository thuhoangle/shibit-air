import type { SleepBlock, Stamp } from "tinh-toan";
import { type Health, median } from "#app/derive/health.ts";
import {
  MINIMUM_NIGHTS,
  NOON,
  settledDetails,
  settledNights,
  sinceNoon,
  usualBedtimeMinute,
  usualLowestMinute,
  usualOf,
} from "#app/derive/sleep-usual.ts";
import { clockOf, clockTime, spokenDuration } from "#shared/format.ts";
import type { NightDetail } from "#shared/snapshot.ts";

/** Differences smaller than these happen most nights and are not worth a line. */
const WORTH_SAYING = { bedtime: 15, awake: 5, lowestHeartRate: 30, asleep: 45 };

export type Difference = { readonly time: string; readonly title: string; readonly usual: string };

export type LastNight =
  | { readonly status: "no-night" }
  | { readonly status: "not-enough-data"; readonly have: number; readonly need: number }
  /** Nothing stood out, but not everything could be compared. */
  | { readonly status: "unclear" }
  | { readonly status: "ok"; readonly differences: readonly Difference[] };

/** Null when last night or the usual is unknown. */
type Compared = readonly Difference[] | null;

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

/** No waking counts as zero only on a night whose stages were measured. */
function awakeMinutes({ longestAwake, stageMinutes }: NightDetail): number | null {
  return longestAwake?.minutes ?? (stageMinutes ? 0 : null);
}

function usualAwakeMinutes(health: Health): number | null {
  const known = settledDetails(health)
    .map(awakeMinutes)
    .filter((minutes) => minutes !== null);
  return known.length < MINIMUM_NIGHTS ? null : median(known);
}

function awakeDifference(health: Health, detail: NightDetail): Compared {
  const awake = detail.longestAwake;
  const usual = usualAwakeMinutes(health);
  if (usual === null) return null;
  if (!awake || awake.minutes - usual < WORTH_SAYING.awake) return detail.stageMinutes ? [] : null;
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

function lowestHeartRateDifference(health: Health, detail: NightDetail): Compared {
  const stamp = detail.lowestHeartRateAt;
  const usual = usualLowestMinute(health);
  if (!stamp || usual === null) return null;
  return timingDifference(
    { stamp, usual, least: WORTH_SAYING.lowestHeartRate },
    (isLate, by) => `Tim chậm nhất, ${isLate ? "trễ" : "sớm"} ${by}`,
  );
}

function lengthDifference(health: Health, night: SleepBlock): Compared {
  const { minutesAsleep, provisional, end } = night;
  const past = settledNights(health).flatMap(({ date, minutesAsleep: value }) =>
    value === null ? [] : [{ date, value }],
  );
  const usual = usualOf(past, night.date, WORTH_SAYING.asleep);
  if (minutesAsleep === null || provisional || !usual) return null;
  if (minutesAsleep >= usual.low && minutesAsleep <= usual.high) return [];
  return [
    {
      time: clockTime(end),
      title: `Ngủ ${spokenDuration(minutesAsleep)}`,
      usual: `Thường ${spokenDuration(usual.middle)}`,
    },
  ];
}

/** What was unlike the user's usual nights, in the order it happened. */
export function readLastNight(health: Health): LastNight {
  const { today, nightOn, snapshot } = health;
  const night = nightOn(today);
  if (!night) return { status: "no-night" };
  const usualBedtime = usualBedtimeMinute(health);
  if (usualBedtime === null) {
    return { status: "not-enough-data", have: settledNights(health).length, need: MINIMUM_NIGHTS };
  }
  const bedtime = timingDifference(
    { stamp: night.start, usual: usualBedtime, least: WORTH_SAYING.bedtime },
    (isLate, by) => `Đi ngủ ${isLate ? "muộn" : "sớm"} ${by}`,
  );
  const detail = snapshot.nightDetails.find(({ date }) => date === today);
  const compared: Compared[] = [
    bedtime,
    detail ? awakeDifference(health, detail) : null,
    detail ? lowestHeartRateDifference(health, detail) : null,
    lengthDifference(health, night),
  ];
  const differences = compared.flatMap((found) => found ?? []);
  const isUnclear = differences.length === 0 && compared.includes(null);
  return isUnclear ? { status: "unclear" } : { status: "ok", differences };
}
