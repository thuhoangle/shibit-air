import {
  type LocalDate,
  type Measure,
  type SleepBalance,
  type SleepBlock,
  type Stamp,
  localDate,
  sleepBalance,
  stitchNights,
} from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { type Zone, createZone } from "tinh-toan/zone.ts";
import type { Snapshot } from "#shared/snapshot.ts";

/** The snapshot plus the few results that several screens need. */
/** Why the last read from this app's own server failed while older numbers stay on screen. */
export type MissedRead = "offline" | "signed-out" | "failed";

export type Health = {
  readonly snapshot: Snapshot;
  readonly missedRead: MissedRead | null;
  readonly now: Stamp;
  readonly today: LocalDate;
  readonly zone: Zone;
  readonly nights: readonly SleepBlock[];
  readonly nightOn: (date: LocalDate) => SleepBlock | undefined;
  readonly balance: SleepBalance;
};

/** `minutes` is the night alone; the difference from the target also counts naps. */
export type LastSleep =
  | {
      readonly status: "ok";
      readonly minutes: number;
      readonly napMinutes: number;
      readonly differenceMinutes: number;
    }
  | { readonly status: "provisional"; readonly minutes: number }
  | { readonly status: "unknown-nap"; readonly minutes: number }
  | { readonly status: "no-minutes" }
  | { readonly status: "missing" };

export function readHealth(
  snapshot: Snapshot,
  clock: number,
  missedRead: MissedRead | null = null,
): Health {
  const zone = createZone(snapshot.timeZone);
  const now = zone.stampAt(snapshot.sampleNow ?? clock);
  const stitched = stitchNights(snapshot.sleep);
  const byDate = new Map(stitched.nights.map((night) => [night.date, night]));
  return {
    snapshot,
    missedRead,
    now,
    today: localDate(now),
    zone,
    nights: stitched.nights,
    nightOn: (date) => byDate.get(date),
    balance: sleepBalance(stitched, now, { targetMinutes: snapshot.settings.targetMinutes }),
  };
}

export function lastSleep({ today, nightOn, balance }: Health): LastSleep {
  const night = nightOn(today);
  if (!night) return { status: "missing" };
  const minutes = night.minutesAsleep;
  if (minutes === null) return { status: "no-minutes" };
  if (night.provisional) return { status: "provisional", minutes };
  const day = balance.days.find(({ date }) => date === today);
  if (!day || day.provisional) return { status: "unknown-nap", minutes };
  const isEnough = day.shortfallMinutes === 0 && day.surplusMinutes === 0;
  return {
    status: "ok",
    minutes,
    napMinutes: day.napMinutes,
    differenceMinutes: isEnough ? 0 : day.differenceMinutes,
  };
}

export function valueOn(health: Health, measure: Measure, date: LocalDate): number | null {
  return health.snapshot.daily[measure].find((entry) => entry.date === date)?.value ?? null;
}

/** Oldest first, ending on `last`. */
export function datesEndingOn(last: LocalDate, count: number): LocalDate[] {
  return Array.from({ length: count }, (_, index) => addDays(last, index - count + 1));
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

export function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
