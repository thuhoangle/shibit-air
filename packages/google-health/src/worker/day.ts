import {
  type RawHeartRateWindow,
  type RawSleepPoint,
  type RawStepsDay,
  parseDaily,
  parseHeartRate,
  parseSleep,
  parseSteps,
} from "google-health/parse.ts";
import { toLocalIso } from "google-health/time.ts";

const MINUTE_MS = 60_000;

export interface SleepSummary {
  start: string;
  end: string;
  minutesAsleep: number;
  minutesAwake: number;
  stageMinutes: Record<string, number>;
  isMain: boolean;
  isNap: boolean;
  isProcessed: boolean;
}

export interface DaySummary {
  sleep?: SleepSummary[];
  sleepingHeartRate?: { min: number; avg: number; max: number };
  hrvMs?: number;
  restingHeartRate?: number;
  spo2Percent?: number;
  breathsPerMinute?: number;
  sleepSkinTemperatureCelsius?: number;
  steps?: number;
}

export interface HeartRateSeries {
  start: string;
  bpm: (number | null)[];
}

export interface Day {
  summary: DaySummary;
  detail: { sleepPoints?: RawSleepPoint[]; heartRate?: HeartRateSeries[] };
}

export interface GoogleData {
  sleep: RawSleepPoint[];
  heartRate: { session: RawSleepPoint; windows: RawHeartRateWindow[] }[];
  hrv: unknown[];
  restingHeartRate: unknown[];
  spo2: unknown[];
  breathing: unknown[];
  temperature: unknown[];
  steps: RawStepsDay[];
}

type NumberKey = {
  [K in keyof DaySummary]-?: DaySummary[K] extends number | undefined ? K : never;
}[keyof DaySummary];

/** Lays per-minute averages on a fixed grid, leaving null where the band had no reading. */
function toSeries(session: RawSleepPoint, windows: RawHeartRateWindow[]): HeartRateSeries {
  const { startTime, endTime, startUtcOffset } = session.sleep.interval;
  const start = Date.parse(startTime);
  const minutes = Math.ceil((Date.parse(endTime) - start) / MINUTE_MS);
  const bpm = Array<number | null>(minutes).fill(null);
  for (const window of parseHeartRate(windows)) {
    const index = Math.floor((Date.parse(window.startTime) - start) / MINUTE_MS);
    if (index >= 0 && index < minutes) bpm[index] = Math.round(window.avg);
  }
  return { start: toLocalIso(startTime, startUtcOffset), bpm };
}

function summarizeHeartRate(windows: RawHeartRateWindow[]) {
  const values = parseHeartRate(windows);
  if (values.length === 0) return undefined;
  const total = values.reduce((sum, minute) => sum + minute.avg, 0);
  return {
    min: Math.min(...values.map((minute) => minute.min)),
    avg: Math.round(total / values.length),
    max: Math.max(...values.map((minute) => minute.max)),
  };
}

type DayOf = (date: string) => Day;

/**
 * Returns the local wake date of the night that ended on each UTC date. It is null when two nights
 * did, such as waking at 7:20 and then at 6:40 in Vietnam, because nothing tells them apart.
 */
function addSleep(dayOf: DayOf, points: RawSleepPoint[]): Map<string, string | null> {
  const wakeDates = new Map<string, string | null>();
  const oldestFirst = points.toSorted(
    (a, b) => Date.parse(a.sleep.interval.startTime) - Date.parse(b.sleep.interval.startTime),
  );
  for (const point of oldestFirst) {
    const session = parseSleep(point);
    const { summary, detail } = dayOf(session.wakeDate);
    if (!session.isNap) {
      const other = wakeDates.get(session.utcEndDate) ?? session.wakeDate;
      const isShared = wakeDates.get(session.utcEndDate) === null || other !== session.wakeDate;
      wakeDates.set(session.utcEndDate, isShared ? null : session.wakeDate);
    }
    (summary.sleep ??= []).push({
      start: session.localStart,
      end: session.localEnd,
      minutesAsleep: session.minutesAsleep,
      minutesAwake: session.minutesAwake,
      stageMinutes: session.stageMinutes,
      isMain: session.isMain,
      isNap: session.isNap,
      isProcessed: session.isProcessed,
    });
    (detail.sleepPoints ??= []).push(point);
  }
  return wakeDates;
}

function addHeartRate(dayOf: DayOf, nights: GoogleData["heartRate"]): void {
  const windowsByDate = new Map<string, RawHeartRateWindow[]>();
  for (const { session, windows } of nights) {
    const date = parseSleep(session).wakeDate;
    (dayOf(date).detail.heartRate ??= []).push(toSeries(session, windows));
    windowsByDate.set(date, [...(windowsByDate.get(date) ?? []), ...windows]);
  }
  for (const [date, windows] of windowsByDate) {
    const heartRate = summarizeHeartRate(windows);
    if (heartRate) dayOf(date).summary.sleepingHeartRate = heartRate;
  }
}

function addDailyValues(dayOf: DayOf, data: GoogleData): void {
  const setDaily = (key: NumberKey, points: unknown[], field: string, valueKey: string) => {
    for (const { date, value } of parseDaily(points, field, valueKey)) {
      dayOf(date).summary[key] = value;
    }
  };
  setDaily(
    "hrvMs",
    data.hrv,
    "dailyHeartRateVariability",
    "averageHeartRateVariabilityMilliseconds",
  );
  setDaily("restingHeartRate", data.restingHeartRate, "dailyRestingHeartRate", "beatsPerMinute");
  setDaily("breathsPerMinute", data.breathing, "dailyRespiratoryRate", "breathsPerMinute");
  setDaily(
    "sleepSkinTemperatureCelsius",
    data.temperature,
    "dailySleepTemperatureDerivations",
    "nightlyTemperatureCelsius",
  );
}

export function buildDays(data: GoogleData): Map<string, Day> {
  const days = new Map<string, Day>();
  const dayOf = (date: string): Day => {
    const day = days.get(date) ?? { summary: {}, detail: {} };
    days.set(date, day);
    return day;
  };
  const wakeDates = addSleep(dayOf, data.sleep);
  addHeartRate(dayOf, data.heartRate);
  addDailyValues(dayOf, data);
  // Google dates this type by the UTC day of waking, so only a session can tell the local date.
  const spo2 = parseDaily(data.spo2, "dailyOxygenSaturation", "averagePercentage");
  for (const { date, value } of spo2) {
    const wakeDate = wakeDates.get(date);
    if (wakeDate) dayOf(wakeDate).summary.spo2Percent = value;
  }
  for (const { date, value } of parseSteps(data.steps)) dayOf(date).summary.steps = value;
  return days;
}
