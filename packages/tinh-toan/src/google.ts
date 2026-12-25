import { MINUTE_MS, minutesBetween } from "./time.ts";
import type { LocalDate, Stamp } from "./time.ts";
import type { DailyValue, Measure, SleepSession, Workout } from "./types.ts";

export type Rejected = { readonly index: number; readonly reason: string };
export type ReadResult<T> = { readonly records: T[]; readonly rejected: Rejected[] };

type Json = Record<string, unknown>;

const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const DURATION = /^-?\d+(?:\.\d+)?s$/;
const MAX_OFFSET_MINUTES = 18 * 60;
const MAX_SESSION_MINUTES = 24 * 60;
const ASLEEP_STAGES = new Set(["LIGHT", "DEEP", "REM", "ASLEEP"]);

const DAILY_FIELDS: Record<Measure, { readonly type: string; readonly value: string }> = {
  restingHeartRate: { type: "dailyRestingHeartRate", value: "beatsPerMinute" },
  hrv: { type: "dailyHeartRateVariability", value: "averageHeartRateVariabilityMilliseconds" },
  breathingRate: { type: "dailyRespiratoryRate", value: "breathsPerMinute" },
  sleepTemperature: {
    type: "dailySleepTemperatureDerivations",
    value: "nightlyTemperatureCelsius",
  },
};

function asObject(value: unknown, name: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${name} is missing or not an object`);
  }
  return value as Json;
}

/** Google sends int64 fields as strings and doubles as numbers. */
function asNumber(value: unknown): number | null {
  const isNumeric = typeof value === "number" || (typeof value === "string" && value.trim() !== "");
  const parsed = isNumeric ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function asInstant(value: unknown, name: string): number {
  const at = typeof value === "string" && RFC3339.test(value) ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(at)) {
    throw new TypeError(`${name} is not a valid timestamp`);
  }
  return at;
}

function asStamp(interval: Json, edge: "start" | "end"): Stamp {
  const at = asInstant(interval[`${edge}Time`], `${edge}Time`);
  const raw = interval[`${edge}UtcOffset`];
  const offsetMinutes =
    typeof raw === "string" && DURATION.test(raw) ? Number(raw.slice(0, -1)) / 60 : Number.NaN;
  if (!(Math.abs(offsetMinutes) <= MAX_OFFSET_MINUTES)) {
    throw new TypeError(`${edge}UtcOffset is missing or out of range`);
  }
  return { at, offsetMinutes };
}

function asInterval(value: unknown): { start: Stamp; end: Stamp } {
  const interval = asObject(value, "interval");
  const start = asStamp(interval, "start");
  const end = asStamp(interval, "end");
  const minutes = minutesBetween(start, end);
  if (minutes <= 0 || minutes > MAX_SESSION_MINUTES) {
    throw new TypeError("interval must end after it starts and last at most 24 hours");
  }
  return { start, end };
}

function pad(part: unknown, length: number): string {
  return String(part).padStart(length, "0");
}

function asDate(value: unknown): LocalDate {
  const { year, month, day } = asObject(value, "date");
  const date = `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new TypeError("date is not a real calendar date");
  }
  return date;
}

/** `list` names the record `name`; the `reconcile` sample names it `dataPointName`. */
function idOf(point: Json, start: Stamp, end: Stamp): string {
  const id = point["name"] ?? point["dataPointName"];
  return typeof id === "string" && id !== "" ? id : `${start.at}-${end.at}`;
}

function asleepFromStages(stages: unknown): number | null {
  if (!Array.isArray(stages) || stages.length === 0) {
    return null;
  }
  let asleepMs = 0;
  for (const raw of stages) {
    const stage = asObject(raw, "stage");
    if (typeof stage["type"] === "string" && ASLEEP_STAGES.has(stage["type"])) {
      const start = asInstant(stage["startTime"], "stage startTime");
      asleepMs += Math.max(0, asInstant(stage["endTime"], "stage endTime") - start);
    }
  }
  return Math.round(asleepMs / MINUTE_MS);
}

function asleepMinutes(sleep: Json, periodMinutes: number): number | null {
  const isPlausible = (minutes: number | null): minutes is number =>
    minutes !== null && minutes > 0 && minutes <= Math.ceil(periodMinutes);
  const summary = sleep["summary"] === undefined ? {} : asObject(sleep["summary"], "summary");
  const reported = asNumber(summary["minutesAsleep"]);
  if (isPlausible(reported)) {
    return reported;
  }
  const derived = asleepFromStages(sleep["stages"]);
  return isPlausible(derived) ? derived : null;
}

function readPoints<T>(points: unknown, read: (point: Json) => T): ReadResult<T> {
  const result: ReadResult<T> = { records: [], rejected: [] };
  // Google leaves `dataPoints` out of the response when there is nothing to return.
  if (points === undefined) {
    return result;
  }
  if (!Array.isArray(points)) {
    throw new TypeError("dataPoints must be an array; pass the response's dataPoints field");
  }
  for (const [index, point] of points.entries()) {
    try {
      result.records.push(read(asObject(point, "data point")));
    } catch (error) {
      if (!(error instanceof TypeError)) {
        throw error;
      }
      result.rejected.push({ index, reason: error.message });
    }
  }
  return result;
}

/** Reads the `dataPoints` of a `sleep` response. Bad records are listed in `rejected`. */
export function readSleep(points: unknown): ReadResult<SleepSession> {
  return readPoints(points, (point) => {
    const sleep = asObject(point["sleep"], "sleep");
    const { start, end } = asInterval(sleep["interval"]);
    const metadata = sleep["metadata"] === undefined ? {} : asObject(sleep["metadata"], "metadata");
    const processed = metadata["processed"];
    return {
      id: idOf(point, start, end),
      start,
      end,
      minutesAsleep: asleepMinutes(sleep, minutesBetween(start, end)),
      processed: typeof processed === "boolean" ? processed : null,
    };
  });
}

/** Reads the `dataPoints` of an `exercise` response. */
export function readWorkouts(points: unknown): ReadResult<Workout> {
  return readPoints(points, (point) => {
    const exercise = asObject(point["exercise"], "exercise");
    const { start, end } = asInterval(exercise["interval"]);
    const type = exercise["exerciseType"];
    return {
      id: idOf(point, start, end),
      type: typeof type === "string" ? type : "EXERCISE_TYPE_UNSPECIFIED",
      start,
      end,
    };
  });
}

/** Reads the `dataPoints` of the daily data type that holds `measure`. */
export function readDaily(measure: Measure, points: unknown): ReadResult<DailyValue> {
  const field = DAILY_FIELDS[measure];
  return readPoints(points, (point) => {
    const daily = asObject(point[field.type], field.type);
    const value = asNumber(daily[field.value]);
    if (value === null || value <= 0) {
      throw new TypeError(`${field.value} is missing or not above zero`);
    }
    return { date: asDate(daily["date"]), value };
  });
}
