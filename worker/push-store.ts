import type { LocalDate } from "tinh-toan";
import type { NoticeKind, PushAddress, PushDevice, PushState } from "#shared/push.ts";

export type StoredDevice = PushAddress & {
  readonly userId: string;
  readonly origin: string;
  readonly timeZone: string;
  readonly bedtime: number;
  readonly body: number;
  readonly bedtimeSentOn: LocalDate | null;
  readonly bodySentOn: LocalDate | null;
};

const MAX_DEVICES = 5;

const SENT_ON = { bedtime: "bedtime_sent_on", body: "body_sent_on" } as const satisfies Record<
  NoticeKind,
  string
>;

/** The count sits inside the statement, so requests sent at once cannot pass it. */
const SAVE_DEVICE = `
  INSERT INTO push_devices (endpoint, user_id, p256dh, auth, origin, time_zone, bedtime, body)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
  WHERE (SELECT COUNT(*) FROM push_devices WHERE user_id = ?2 AND endpoint <> ?1) < ?9
  ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, origin = excluded.origin, time_zone = excluded.time_zone,
    bedtime = excluded.bedtime, body = excluded.body
  RETURNING endpoint`;

/** False when this person already has the most phones allowed. */
export async function saveDevice(
  db: D1Database,
  userId: string,
  { endpoint, p256dh, auth, timeZone, switches }: PushDevice,
  origin: string,
): Promise<boolean> {
  const { bedtime, body } = switches;
  const row = await db
    .prepare(SAVE_DEVICE)
    .bind(
      endpoint,
      userId,
      p256dh,
      auth,
      origin,
      timeZone,
      Number(bedtime),
      Number(body),
      MAX_DEVICES,
    )
    .first();
  return row !== null;
}

export async function listOwnDevices(
  db: D1Database,
  userId: string,
): Promise<PushState["devices"]> {
  const { results } = await db
    .prepare("SELECT endpoint, bedtime, body FROM push_devices WHERE user_id = ?")
    .bind(userId)
    .all<Pick<StoredDevice, "endpoint" | "bedtime" | "body">>();
  return results.map(({ endpoint, bedtime, body }) => ({
    endpoint,
    switches: { bedtime: bedtime === 1, body: body === 1 },
  }));
}

export async function listListening(db: D1Database): Promise<StoredDevice[]> {
  const { results } = await db
    .prepare(
      `SELECT endpoint, user_id AS userId, p256dh, auth, origin, time_zone AS timeZone, bedtime,
         body, bedtime_sent_on AS bedtimeSentOn, body_sent_on AS bodySentOn
       FROM push_devices WHERE bedtime = 1 OR body = 1 ORDER BY endpoint`,
    )
    .all<StoredDevice>();
  return results;
}

/** Follows a phone when its owner travels, so nothing arrives in the middle of the night. */
export async function movePhone(
  db: D1Database,
  userId: string,
  { endpoint, timeZone }: Pick<PushDevice, "endpoint" | "timeZone">,
): Promise<void> {
  await db
    .prepare("UPDATE push_devices SET time_zone = ? WHERE user_id = ? AND endpoint = ?")
    .bind(timeZone, userId, endpoint)
    .run();
}

/** False when this kind was already sent for that day or has been switched off meanwhile. */
export async function claimSend(
  db: D1Database,
  endpoint: string,
  kind: NoticeKind,
  date: LocalDate,
): Promise<boolean> {
  const column = SENT_ON[kind];
  const row = await db
    .prepare(
      `UPDATE push_devices SET ${column} = ?1
       WHERE endpoint = ?2 AND ${kind} = 1 AND ${column} IS NOT ?1 RETURNING endpoint`,
    )
    .bind(date, endpoint)
    .first();
  return row !== null;
}

/** Lets the next run try again. */
export async function releaseSend(
  db: D1Database,
  endpoint: string,
  kind: NoticeKind,
): Promise<void> {
  await db
    .prepare(`UPDATE push_devices SET ${SENT_ON[kind]} = NULL WHERE endpoint = ?`)
    .bind(endpoint)
    .run();
}

/** The row stays for now with its dates, so switching on again sends nothing twice that day. */
export async function silencePhone(
  db: D1Database,
  userId: string,
  endpoint: string,
): Promise<void> {
  await db
    .prepare("UPDATE push_devices SET bedtime = 0, body = 0 WHERE user_id = ? AND endpoint = ?")
    .bind(userId, endpoint)
    .run();
}

/** Drops the phones that are switched off once their dates no longer matter. */
export async function forgetSilentPhones(db: D1Database, before: LocalDate): Promise<void> {
  await db
    .prepare(
      `DELETE FROM push_devices WHERE bedtime = 0 AND body = 0
         AND COALESCE(bedtime_sent_on, '') < ?1 AND COALESCE(body_sent_on, '') < ?1`,
    )
    .bind(before)
    .run();
}

export async function forgetDevice(db: D1Database, endpoint: string): Promise<void> {
  await db.prepare("DELETE FROM push_devices WHERE endpoint = ?").bind(endpoint).run();
}
