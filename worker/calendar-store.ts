import type { CalendarLabel } from "#shared/snapshot.ts";
import type { Config } from "#worker/config.ts";
import type { FailedStatus } from "#worker/google-access.ts";
import { sealToken } from "#worker/token-box.ts";

export type BusyStretch = readonly [start: number, end: number];

export type StoredCalendar = {
  readonly userId: string;
  readonly id: string;
  readonly label: CalendarLabel;
  readonly isOn: boolean;
  readonly sealedToken: string;
  readonly status: "ok" | FailedStatus;
  readonly lastSyncAt: number | null;
  readonly busyTimes: readonly BusyStretch[];
};

type Row = Omit<StoredCalendar, "isOn" | "busyTimes"> & {
  readonly isOn: number;
  readonly busyTimes: string;
};

export type CalendarRead =
  | {
      readonly status: "ok";
      readonly lastSyncAt: number;
      readonly busyTimes: readonly BusyStretch[];
    }
  | { readonly status: FailedStatus };

const COLUMNS = `user_id AS userId, id, label, is_on AS isOn, sealed_token AS sealedToken, status,
  last_sync_at AS lastSyncAt, busy_times AS busyTimes`;

const toCalendar = (row: Row): StoredCalendar => ({
  ...row,
  isOn: row.isOn === 1,
  busyTimes: JSON.parse(row.busyTimes) as BusyStretch[],
});

export async function listCalendars(db: D1Database, userId: string): Promise<StoredCalendar[]> {
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM calendars WHERE user_id = ? ORDER BY label, id`)
    .bind(userId)
    .all<Row>();
  return results.map(toCalendar);
}

export async function hasCalendar(db: D1Database, userId: string, id: string): Promise<boolean> {
  const query = db.prepare("SELECT id FROM calendars WHERE user_id = ? AND id = ?");
  return (await query.bind(userId, id).first()) !== null;
}

export async function addCalendar(
  config: Config,
  userId: string,
  label: CalendarLabel,
  refreshToken: string,
): Promise<void> {
  const id = crypto.randomUUID();
  const sealedToken = await sealToken(config, { userId, purpose: id }, refreshToken);
  await config.DB.prepare(
    `INSERT INTO calendars (user_id, id, label, sealed_token, status)
     VALUES (?, ?, ?, ?, 'failing')`,
  )
    .bind(userId, id, label, sealedToken)
    .run();
}

/** Drops the stored times, since the person may have picked a different Google account. */
export async function reconnectCalendar(
  config: Config,
  userId: string,
  id: string,
  refreshToken: string,
): Promise<boolean> {
  const sealedToken = await sealToken(config, { userId, purpose: id }, refreshToken);
  const row = await config.DB.prepare(
    `UPDATE calendars
     SET sealed_token = ?, status = 'failing', last_sync_at = NULL, busy_times = '[]'
     WHERE user_id = ? AND id = ? RETURNING id`,
  )
    .bind(sealedToken, userId, id)
    .first();
  return row !== null;
}

/** Switching off also forgets when it was read, or a later switch-on would show a free day. */
export async function switchCalendar(
  db: D1Database,
  userId: string,
  id: string,
  isOn: boolean,
): Promise<boolean> {
  const row = await db
    .prepare(
      `UPDATE calendars SET is_on = ?1, busy_times = iif(?1, busy_times, '[]'),
         last_sync_at = iif(?1, last_sync_at, NULL)
       WHERE user_id = ?2 AND id = ?3 RETURNING id`,
    )
    .bind(isOn ? 1 : 0, userId, id)
    .first();
  return row !== null;
}

export async function removeCalendar(db: D1Database, userId: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM calendars WHERE user_id = ? AND id = ?").bind(userId, id).run();
}

/**
 * A failure only changes the status. Nothing is written once another read has finished, and new
 * times also need the old ones in place, because a switch-off during the read deletes them.
 */
const RECORD_READ = `
  UPDATE calendars
  SET status = ?5, last_sync_at = coalesce(?6, last_sync_at), busy_times = coalesce(?7, busy_times)
  WHERE user_id = ?1 AND id = ?2 AND sealed_token = ?3 AND is_on = 1 AND last_sync_at IS ?4
    AND (?7 IS NULL OR busy_times = ?8)
  RETURNING ${COLUMNS}`;

/** Returns the calendar as it is stored afterwards, or null when it was removed meanwhile. */
export async function recordCalendar(
  db: D1Database,
  before: StoredCalendar,
  read: CalendarRead,
): Promise<StoredCalendar | null> {
  const { userId, id, sealedToken, lastSyncAt } = before;
  const [readAt, busyTimes] =
    read.status === "ok" ? [read.lastSyncAt, JSON.stringify(read.busyTimes)] : [null, null];
  const recorded = await db
    .prepare(RECORD_READ)
    .bind(
      userId,
      id,
      sealedToken,
      lastSyncAt,
      read.status,
      readAt,
      busyTimes,
      JSON.stringify(before.busyTimes),
    )
    .first<Row>();
  const row =
    recorded ??
    (await db
      .prepare(`SELECT ${COLUMNS} FROM calendars WHERE user_id = ? AND id = ?`)
      .bind(userId, id)
      .first<Row>());
  return row && toCalendar(row);
}
