import { type DailyValue, type SleepBlock, type Stamp, usualRange } from "tinh-toan";
import { MINUTE_MS } from "tinh-toan/time.ts";
import { type Health, median } from "#app/derive/health.ts";
import {
  MINIMUM_NIGHTS,
  NOON,
  minuteOn,
  settledDetails,
  sinceNoon,
  usualLowestMinute,
} from "#app/derive/sleep-usual.ts";
import type { Point } from "#app/ui/curve.ts";
import { clockOf, clockTime, duration } from "#shared/format.ts";
import type { NightHeartRate } from "#shared/snapshot.ts";

const LEFT = 4;
const RIGHT = 314;
const HIGHEST_Y = 6;
const LOWEST_Y = 68;
const MOST_PER_BEAT = 3;
const BAND_STEPS = 40;
const WORTH_SAYING_MINUTES = 30;
/** Distance two clock labels need between their anchors. */
const LABEL_ROOM = 64;

export type HeartChart = {
  readonly curves: readonly (readonly Point[])[];
  /** Outlines of the usual range, only over the hours that at least 14 nights reach. */
  readonly bands: readonly (readonly Point[])[];
  readonly lowest: Point;
  /** Null when the label of the lowest point would cover it. */
  readonly start: string | null;
  readonly end: string | null;
  readonly label: string;
};

export type HeartCard = {
  readonly title: string;
  readonly note: string;
  readonly lowestAt: string;
  readonly chart: HeartChart | null;
};

type Step = { readonly x: number; readonly low: number; readonly high: number };

const knownIn = ({ bpm }: NightHeartRate): number[] => bpm.filter((value) => value !== null);

function lowestOf(rate: NightHeartRate | null): number | null {
  const known = rate ? knownIn(rate) : [];
  return known.length > 0 ? Math.min(...known) : null;
}

function xOf({ start, end }: SleepBlock, at: number): number {
  const share = (at - start.at) / (end.at - start.at);
  return LEFT + Math.max(0, Math.min(1, share)) * (RIGHT - LEFT);
}

function runsOf<Item>(items: readonly (Item | null)[]): Item[][] {
  const runs: Item[][] = [[]];
  for (const item of items) {
    if (item === null) runs.push([]);
    else runs.at(-1)?.push(item);
  }
  return runs.filter((run) => run.length > 1);
}

/** Other nights at the same clock time, so the band can be read against the hours below it. */
function usualAt(health: Health, minute: number): { low: number; high: number } | null {
  const values: DailyValue[] = settledDetails(health).flatMap(({ date, heartRate }) => {
    if (!heartRate) return [];
    const step = Math.floor((minute - minuteOn(date, heartRate.start)) / heartRate.stepMinutes);
    const value = heartRate.bpm[step] ?? null;
    return value === null ? [] : [{ date, value }];
  });
  const range = usualRange("restingHeartRate", values, health.today);
  return range.status === "ok" ? range : null;
}

function bandSteps(health: Health, night: SleepBlock): (Step | null)[] {
  const first = minuteOn(night.date, night.start);
  const length = (night.end.at - night.start.at) / MINUTE_MS;
  return Array.from({ length: BAND_STEPS + 1 }, (_, index) => {
    const passed = (length * index) / BAND_STEPS;
    const usual = usualAt(health, first + passed);
    if (!usual) return null;
    return { x: xOf(night, night.start.at + passed * MINUTE_MS), low: usual.low, high: usual.high };
  });
}

function readChart(
  health: Health,
  night: SleepBlock,
  rate: NightHeartRate,
  lowestAt: Stamp,
): HeartChart | null {
  const known = knownIn(rate);
  if (known.length < 2) return null;
  const steps = runsOf(bandSteps(health, night));
  const lows = steps.flat().map(({ low }) => low);
  const highs = steps.flat().map(({ high }) => high);
  const floor = Math.min(...known, ...lows);
  const ceiling = Math.max(...known, ...highs);
  const perBeat = Math.min(MOST_PER_BEAT, (LOWEST_Y - HIGHEST_Y) / Math.max(1, ceiling - floor));
  const y = (bpm: number) => LOWEST_Y - (bpm - floor) * perBeat;
  const stepMs = rate.stepMinutes * MINUTE_MS;
  const points = rate.bpm.map((bpm, index): Point | null =>
    bpm === null ? null : [xOf(night, rate.start.at + (index + 0.5) * stepMs), y(bpm)],
  );
  const lowestX = xOf(night, lowestAt.at);
  const lowestBpm =
    rate.bpm[Math.floor((lowestAt.at - rate.start.at) / stepMs)] ?? Math.min(...known);
  const [start, end] = [clockTime(night.start), clockTime(night.end)];
  return {
    curves: runsOf(points),
    bands: steps.map((run) => [
      ...run.map(({ x, high }): Point => [x, y(high)]),
      ...run.toReversed().map(({ x, low }): Point => [x, y(low)]),
    ]),
    lowest: [lowestX, y(lowestBpm)],
    start: lowestX < LABEL_ROOM ? null : start,
    end: lowestX > RIGHT - LABEL_ROOM ? null : end,
    label: `Nhịp tim từ ${start} đến ${end}, chậm nhất lúc ${clockTime(lowestAt)}`,
  };
}

function headline(difference: number | null, at: string): string {
  if (difference === null) return `Tim chậm nhất lúc ${at}`;
  if (Math.abs(difference) < WORTH_SAYING_MINUTES) return "Tim chậm lại đúng giờ quen";
  const by = duration(Math.abs(difference));
  return `Tim chậm lại ${difference > 0 ? "trễ" : "sớm"} hơn ${by}`;
}

type Lowest = { readonly bpm: number | null; readonly minute: number | null };

function usualLowest(health: Health): Lowest {
  const lows = settledDetails(health).flatMap(({ heartRate }) => lowestOf(heartRate) ?? []);
  return {
    bpm: lows.length < MINIMUM_NIGHTS ? null : median(lows),
    minute: usualLowestMinute(health),
  };
}

function comparison(bpm: number | null, at: string, usual: Lowest): string {
  if (usual.minute === null) return bpm === null ? "" : `Thấp nhất ${Math.round(bpm)} nhịp.`;
  const now = bpm === null ? `Thấp nhất lúc ${at}` : `Thấp nhất ${Math.round(bpm)} lúc ${at}`;
  const often = bpm === null || usual.bpm === null ? "" : `${Math.round(usual.bpm)} `;
  return `${now}, thường là ${often}lúc ${clockOf(usual.minute + NOON)}.`;
}

/** Null when the band recorded no slowest moment for last night. */
export function readHeartCard(health: Health): HeartCard | null {
  const night = health.nightOn(health.today);
  const detail = health.snapshot.nightDetails.find(({ date }) => date === health.today);
  if (!night || !detail?.lowestHeartRateAt) return null;
  const { lowestHeartRateAt, heartRate } = detail;
  const usual = usualLowest(health);
  const lowestAt = clockTime(lowestHeartRateAt);
  const difference =
    usual.minute === null ? null : Math.round(sinceNoon(lowestHeartRateAt) - usual.minute);
  return {
    title: headline(difference, lowestAt),
    note: comparison(lowestOf(heartRate), lowestAt, usual),
    lowestAt,
    chart: heartRate && readChart(health, night, heartRate, lowestHeartRateAt),
  };
}
