import type { SyncResult } from "google-health/worker/sync.ts";

/** The sealed token names one sign-in: signing in again replaces it. */
export interface SignedIn {
  userId: string;
  sealedToken: string;
}

/** Counts the sleep sessions of each day that already have a heart rate series. */
export async function countHeartRate(db: D1Database, userId: string): Promise<Map<string, number>> {
  const { results } = await db
    .prepare(
      `SELECT date, json_array_length(data, '$.detail.heartRate') AS series FROM days
       WHERE user_id = ? AND json_array_length(data, '$.detail.heartRate') > 0 ORDER BY date DESC LIMIT 20`,
    )
    .bind(userId)
    .all<{ date: string; series: number }>();
  return new Map(results.map((row) => [row.date, row.series]));
}

const IS_STILL_CONNECTED =
  "EXISTS (SELECT 1 FROM health_connections WHERE user_id = ?1 AND sealed_token = ?2)";

const UPSERT_DAY = `
  INSERT INTO days (user_id, date, data, updated_at)
  SELECT ?1, ?3, ?4, ?5 WHERE ${IS_STILL_CONNECTED}
  ON CONFLICT (user_id, date) DO UPDATE
  SET data = json_patch(days.data, excluded.data), updated_at = excluded.updated_at`;

/**
 * The first date of the read is left alone: its nights end closest to where Google cuts the range,
 * and a record without an offset is stored a day off.
 */
const CLEAR_DELETED_SLEEP = `
  UPDATE days
  SET data = json_remove(data, '$.detail.sleepPoints', '$.detail.heartRate',
        '$.summary.sleep', '$.summary.sleepingHeartRate'),
      updated_at = ?6
  WHERE user_id = ?1 AND date > ?3 AND date < ?4
    AND date NOT IN (SELECT value FROM json_each(?5))
    AND json_type(data, '$.detail.sleepPoints') IS NOT NULL
    AND ${IS_STILL_CONNECTED}`;

/**
 * Merges into the stored day, so a value missing from this run keeps its earlier reading. Sleep is
 * the exception: a complete read is the full list, so stored nights it lacks were deleted.
 */
export async function saveDays(
  db: D1Database,
  { userId, sealedToken }: SignedIn,
  { days, sleepRange }: Pick<SyncResult, "days" | "sleepRange">,
  now: Date,
): Promise<void> {
  const updatedAt = now.toISOString();
  const upsert = db.prepare(UPSERT_DAY);
  const statements = [...days].map(([date, day]) =>
    upsert.bind(userId, sealedToken, date, JSON.stringify(day), updatedAt),
  );
  if (sleepRange) {
    const { start, end } = sleepRange;
    const slept = [...days].filter(([, { detail }]) => detail.sleepPoints).map(([date]) => date);
    statements.push(
      db
        .prepare(CLEAR_DELETED_SLEEP)
        .bind(userId, sealedToken, start, end, JSON.stringify(slept), updatedAt),
    );
  }
  if (statements.length > 0) await db.batch(statements);
}
