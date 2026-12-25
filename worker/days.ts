import {
  type DailyValue,
  type LocalDate,
  type Measure,
  type SleepSession,
  readSleep,
} from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import type { NightDetail } from "#shared/snapshot.ts";
import { describeNights } from "#worker/night-details.ts";
import type { HeartRateSeries } from "#worker/night-heart-rate.ts";
import type { SessionStages } from "#worker/night-stages.ts";

const DAYS = 92;
const DETAILED_NIGHTS = 31;

type DayRow = Readonly<Record<Measure | "oxygen" | "steps", number | null>> & {
  readonly date: LocalDate;
  readonly sleepPoints: string;
  readonly stages: string | null;
  readonly heartRate: string | null;
};

export type StoredHealth = {
  readonly sleep: readonly SleepSession[];
  readonly nightDetails: readonly NightDetail[];
  readonly daily: Readonly<Record<Measure, readonly DailyValue[]>>;
  readonly oxygen: readonly DailyValue[];
  readonly steps: readonly DailyValue[];
};

/**
 * SQLite does the trimming because stages and minute heart rate are most of each row. Whole
 * records keep their stages only where `readSleep` has to work out the sleep time from them.
 */
const SELECT_DAYS = `
  SELECT date,
    (SELECT json_group_array(json(
       CASE WHEN CAST(json_extract(value, '$.sleep.summary.minutesAsleep') AS REAL) > 0
         AND CAST(json_extract(value, '$.sleep.summary.minutesAsleep') AS REAL) < 1 +
           (julianday(json_extract(value, '$.sleep.interval.endTime')) -
            julianday(json_extract(value, '$.sleep.interval.startTime'))) * 1440
       THEN json_remove(value, '$.sleep.stages', '$.sleep.summary.stagesSummary')
       ELSE value END))
     FROM json_each(days.data, '$.detail.sleepPoints')) AS sleepPoints,
    CASE WHEN date >= ?3 THEN
      (SELECT json_group_array(json_array(
         unixepoch(json_extract(point.value, '$.sleep.interval.startTime')),
         unixepoch(json_extract(point.value, '$.sleep.interval.endTime')),
         json((SELECT json_group_array(json_array(
             json_extract(stage.value, '$.type'),
             unixepoch(json_extract(stage.value, '$.startTime')),
             unixepoch(json_extract(stage.value, '$.endTime'))))
           FROM json_each(point.value, '$.sleep.stages') AS stage))))
       FROM json_each(days.data, '$.detail.sleepPoints') AS point) END AS stages,
    CASE WHEN date >= ?3 THEN json_extract(data, '$.detail.heartRate') END AS heartRate,
    json_extract(data, '$.summary.hrvMs') AS hrv,
    json_extract(data, '$.summary.restingHeartRate') AS restingHeartRate,
    json_extract(data, '$.summary.breathsPerMinute') AS breathingRate,
    json_extract(data, '$.summary.sleepSkinTemperatureCelsius') AS sleepTemperature,
    json_extract(data, '$.summary.spo2Percent') AS oxygen,
    json_extract(data, '$.summary.steps') AS steps
  FROM days WHERE user_id = ?1 AND date >= ?2 ORDER BY date`;

function parseList<T>(text: string | null): T[] {
  return text === null ? [] : (JSON.parse(text) as T[]);
}

function readSessions(rows: readonly DayRow[]): SleepSession[] {
  const { records, rejected } = readSleep(rows.flatMap((row) => parseList(row.sleepPoints)));
  if (rejected.length > 0) console.warn("sleep-records-rejected", rejected.length);
  return records.toSorted((a, b) => a.start.at - b.start.at);
}

function valuesOf(
  rows: readonly DayRow[],
  key: Measure | "oxygen" | "steps",
  minimum: number,
): DailyValue[] {
  const values: DailyValue[] = [];
  for (const row of rows) {
    const value = row[key];
    if (value !== null && value >= minimum) values.push({ date: row.date, value });
  }
  return values;
}

export function buildHealth(rows: readonly DayRow[], detailFrom: LocalDate): StoredHealth {
  const sleep = readSessions(rows);
  const measure = (key: Measure | "oxygen") => valuesOf(rows, key, Number.MIN_VALUE);
  return {
    sleep,
    nightDetails: describeNights({
      sleep,
      from: detailFrom,
      stages: rows.flatMap((row) => parseList<SessionStages>(row.stages)),
      heartRate: rows.flatMap((row) => parseList<HeartRateSeries>(row.heartRate)),
    }),
    daily: {
      hrv: measure("hrv"),
      restingHeartRate: measure("restingHeartRate"),
      breathingRate: measure("breathingRate"),
      sleepTemperature: measure("sleepTemperature"),
    },
    oxygen: measure("oxygen"),
    steps: valuesOf(rows, "steps", 0),
  };
}

export async function readHealth(
  db: D1Database,
  userId: string,
  now: number,
): Promise<StoredHealth> {
  // The user's local date can be a day away from the UTC date, so both ranges start a day early.
  const today = new Date(now).toISOString().slice(0, 10);
  const detailFrom = addDays(today, -DETAILED_NIGHTS);
  const { results } = await db
    .prepare(SELECT_DAYS)
    // A night's first part can be stored under the evening before it.
    .bind(userId, addDays(today, -DAYS), addDays(detailFrom, -1))
    .all<DayRow>();
  return buildHealth(results, detailFrom);
}
