import { type LocalDate, type SleepBlock, type SleepSession, stitchNights } from "tinh-toan";
import { MINUTE_MS } from "tinh-toan/time.ts";
import type { NightDetail } from "#shared/snapshot.ts";
import {
  type HeartRateSeries,
  averageHeartRate,
  indexHeartRate,
  lowestHeartRateAt,
} from "#worker/night-heart-rate.ts";
import {
  type SessionStages,
  indexStages,
  layOut,
  sumMinutes,
  toStages,
} from "#worker/night-stages.ts";

type NightSources = {
  readonly sleep: readonly SleepSession[];
  readonly from: LocalDate;
  readonly stages: readonly SessionStages[];
  readonly heartRate: readonly HeartRateSeries[];
};

function longestAwake(
  { start }: SleepBlock,
  stretches: ReturnType<typeof layOut>,
): NightDetail["longestAwake"] {
  const [longest] = stretches
    .filter(({ name }) => name === "awake")
    .toSorted((a, b) => b.end - b.start - (a.end - a.start));
  if (!longest) return null;
  return {
    start: { at: longest.start, offsetMinutes: start.offsetMinutes },
    minutes: Math.round((longest.end - longest.start) / MINUTE_MS),
  };
}

export function describeNights(sources: NightSources): NightDetail[] {
  const stagesOf = indexStages(sources.stages);
  const seriesOf = indexHeartRate(sources.heartRate);
  const nights = stitchNights(sources.sleep).nights.filter(({ date }) => date >= sources.from);
  const latest = nights.at(-1);
  return nights.map((night) => {
    const stretches = layOut(night, stagesOf);
    const stages = toStages(stretches);
    return {
      date: night.date,
      longestAwake: longestAwake(night, stretches),
      lowestHeartRateAt: lowestHeartRateAt(night, seriesOf),
      stages: night === latest ? stages : null,
      stageMinutes: stages && sumMinutes(stages),
      heartRate: averageHeartRate(night, seriesOf),
    };
  });
}
