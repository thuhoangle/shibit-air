import { type CivilDate, isoDate, toLocalIso, utcDate } from "google-health/time.ts";

interface RawStageSummary {
  type: string;
  minutes?: string;
}

interface RawStage {
  type: string;
  startTime: string;
  endTime: string;
  startUtcOffset?: string;
  endUtcOffset?: string;
}

export interface RawSleepPoint {
  sleep: {
    interval: {
      startTime: string;
      endTime: string;
      startUtcOffset?: string;
      endUtcOffset?: string;
    };
    type?: string;
    metadata?: { mainSleep?: boolean; nap?: boolean; processed?: boolean };
    stages?: RawStage[];
    summary?: { minutesAsleep?: string; minutesAwake?: string; stagesSummary?: RawStageSummary[] };
  };
}

export interface SleepSession {
  startTime: string;
  endTime: string;
  localStart: string;
  localEnd: string;
  wakeDate: string;
  utcEndDate: string;
  type: string;
  isMain: boolean;
  isNap: boolean;
  isProcessed: boolean;
  minutesAsleep: number;
  minutesAwake: number;
  stageMinutes: Record<string, number>;
}

export interface DailyValue {
  date: string;
  value: number;
}

export interface HeartRateMinute {
  startTime: string;
  min: number;
  avg: number;
  max: number;
}

type RawSleep = RawSleepPoint["sleep"];

function readFlags({ mainSleep, nap, processed }: NonNullable<RawSleep["metadata"]>) {
  return { isMain: mainSleep ?? false, isNap: nap ?? false, isProcessed: processed ?? false };
}

function readMinutes(summary: NonNullable<RawSleep["summary"]>) {
  return {
    minutesAsleep: Number(summary.minutesAsleep ?? 0),
    minutesAwake: Number(summary.minutesAwake ?? 0),
    stageMinutes: Object.fromEntries(
      (summary.stagesSummary ?? []).map((stage) => [stage.type, Number(stage.minutes ?? 0)]),
    ),
  };
}

export function parseSleep({ sleep }: RawSleepPoint): SleepSession {
  const { interval, metadata, summary } = sleep;
  const localEnd = toLocalIso(interval.endTime, interval.endUtcOffset);
  return {
    startTime: interval.startTime,
    endTime: interval.endTime,
    localStart: toLocalIso(interval.startTime, interval.startUtcOffset),
    localEnd,
    wakeDate: localEnd.slice(0, 10),
    utcEndDate: utcDate(interval.endTime),
    type: sleep.type ?? "UNKNOWN",
    ...readFlags(metadata ?? {}),
    ...readMinutes(summary ?? {}),
  };
}

/** Reads `point[field][valueKey]` from a daily data type, skipping points without that value. */
export function parseDaily(points: unknown[], field: string, valueKey: string): DailyValue[] {
  const values: DailyValue[] = [];
  for (const point of points as Record<string, Record<string, unknown> | undefined>[]) {
    const daily = point[field];
    if (daily?.[valueKey] === undefined) continue;
    values.push({ date: isoDate(daily["date"] as CivilDate), value: Number(daily[valueKey]) });
  }
  return values.toSorted((a, b) => a.date.localeCompare(b.date));
}

export interface RawStepsDay {
  civilStartTime: { date: CivilDate };
  steps?: { countSum?: string };
}

/** Google omits `steps` when the band was not worn, which differs from a worn day with 0 steps. */
export function parseSteps(points: RawStepsDay[]): DailyValue[] {
  return points
    .flatMap(({ civilStartTime, steps }) =>
      steps ? [{ date: isoDate(civilStartTime.date), value: Number(steps.countSum ?? 0) }] : [],
    )
    .toSorted((a, b) => a.date.localeCompare(b.date));
}

export interface RawHeartRateWindow {
  startTime: string;
  heartRate?: { beatsPerMinuteMin: number; beatsPerMinuteAvg: number; beatsPerMinuteMax: number };
}

export function parseHeartRate(points: RawHeartRateWindow[]): HeartRateMinute[] {
  return points
    .flatMap(({ startTime, heartRate }) =>
      heartRate
        ? [
            {
              startTime,
              min: heartRate.beatsPerMinuteMin,
              avg: heartRate.beatsPerMinuteAvg,
              max: heartRate.beatsPerMinuteMax,
            },
          ]
        : [],
    )
    .toSorted((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
}
