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

const SENT_ON = { bedtime: "bedtime_sent_on", body: "body_sent_on" } as const satisfies Record<
  NoticeKind,
  string
>;

const SAVE_DEVICE = `
  INSERT INTO push_devices (endpoint, user_id, p256dh, auth, origin, time_zone, bedtime, body)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, origin = excluded.origin, time_zone = excluded.time_zone,
    bedtime = excluded.bedtime, body = excluded.body`;

export async function saveDevice(
  db: D1Database,
  userId: string,
  { endpoint, p256dh, auth, timeZone, switches }: PushDevice,
  origin: string,
): Promise<void> {
  const { bedtime, body } = switches;
  await db
    .prepare(SAVE_DEVICE)
    .bind(endpoint, userId, p256dh, auth, origin, timeZone, Number(bedtime), Number(body))
    .run();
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

/** Follows the phone when its owner travels, so nothing arrives in the middle of the night. */
export async function moveDevices(db: D1Database, userId: string, timeZone: string): Promise<void> {
  await db
    .prepare("UPDATE push_devices SET time_zone = ?1 WHERE user_id = ?2 AND time_zone <> ?1")
    .bind(timeZone, userId)
    .run();
}

/** False when this kind was already sent that day or has been switched off meanwhile. */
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

/** Lets the next hour try again. */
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

export async function removeOwnDevice(
  db: D1Database,
  userId: string,
  endpoint: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM push_devices WHERE user_id = ? AND endpoint = ?")
    .bind(userId, endpoint)
    .run();
}

export async function forgetDevice(db: D1Database, endpoint: string): Promise<void> {
  await db.prepare("DELETE FROM push_devices WHERE endpoint = ?").bind(endpoint).run();
}
