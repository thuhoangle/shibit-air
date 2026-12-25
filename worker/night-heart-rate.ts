import type { SleepBlock, SleepSession, Stamp } from "tinh-toan";
import { MINUTE_MS } from "tinh-toan/time.ts";
import type { NightHeartRate } from "#shared/snapshot.ts";

/** One reading per minute. */
type Readings = readonly (number | null)[];
type SeriesByStart = ReadonlyMap<string, Readings>;

/** `start` is local wall-clock time to the minute, without an offset. */
export type HeartRateSeries = { readonly start: string; readonly bpm: Readings };

type Low = { readonly at: Stamp; readonly bpm: number };

const WINDOW = 5;
const MIN_READINGS = 4;
const STEP_MINUTES = 10;

const localMinute = ({ at, offsetMinutes }: Stamp): string =>
  new Date(at + offsetMinutes * MINUTE_MS).toISOString().slice(0, 16);

export const indexHeartRate = (series: readonly HeartRateSeries[]): SeriesByStart =>
  new Map(series.map(({ start, bpm }) => [start, bpm]));

const readingsOf = ({ start }: SleepSession, seriesOf: SeriesByStart): Readings =>
  seriesOf.get(localMinute(start)) ?? [];

/** Leaves out the highest and lowest reading, so one stray minute cannot set the result. */
function steadyAverage(bpm: Readings, from: number): number | null {
  let count = 0;
  let sum = 0;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (let index = from; index < from + WINDOW; index += 1) {
    const value = bpm[index] ?? null;
    if (value === null) continue;
    count += 1;
    sum += value;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  return count < MIN_READINGS ? null : (sum - low - high) / (count - 2);
}

function lowestIn({ start }: SleepSession, bpm: Readings): Low | null {
  let lowest: Low | null = null;
  for (let from = 0; from + WINDOW <= bpm.length; from += 1) {
    const average = steadyAverage(bpm, from);
    if (average === null || (lowest && average >= lowest.bpm)) continue;
    const middle = from + Math.floor(WINDOW / 2);
    lowest = { bpm: average, at: { ...start, at: start.at + middle * MINUTE_MS } };
  }
  return lowest;
}

export function lowestHeartRateAt({ segments }: SleepBlock, seriesOf: SeriesByStart): Stamp | null {
  const lows = segments
    .map((segment) => lowestIn(segment, readingsOf(segment, seriesOf)))
    .filter((low) => low !== null);
  const [lowest] = lows.toSorted((a, b) => a.bpm - b.bpm);
  return lowest?.at ?? null;
}

/** The last step is shorter when the night does not end on a whole step. */
export function averageHeartRate(
  night: SleepBlock,
  seriesOf: SeriesByStart,
): NightHeartRate | null {
  const stepMs = STEP_MINUTES * MINUTE_MS;
  const steps = Array.from({ length: Math.ceil((night.end.at - night.start.at) / stepMs) }, () => ({
    sum: 0,
    count: 0,
  }));
  for (const segment of night.segments) {
    const offset = segment.start.at - night.start.at;
    for (const [minute, value] of readingsOf(segment, seriesOf).entries()) {
      const step = steps[Math.floor((offset + minute * MINUTE_MS) / stepMs)];
      if (value === null || !step) continue;
      step.sum += value;
      step.count += 1;
    }
  }
  if (steps.every(({ count }) => count === 0)) return null;
  const bpm = steps.map(({ sum, count }) =>
    count === 0 ? null : Math.round((sum / count) * 10) / 10,
  );
  return { start: night.start, stepMinutes: STEP_MINUTES, bpm };
}
