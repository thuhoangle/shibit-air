import type { BandWear, Connection } from "#shared/snapshot.ts";
import type { Config } from "#worker/config.ts";
import { sealToken } from "#worker/token-box.ts";

type StoredStatus = Exclude<Connection["status"], "never-connected">;

export type HealthConnection = {
  readonly userId: string;
  readonly sealedToken: string;
  readonly status: StoredStatus;
  readonly lastSyncAt: number | null;
  readonly bandSyncAt: number | null;
  readonly bandWear: BandWear | null;
};

type Row = Omit<HealthConnection, "bandWear"> & { readonly bandWear: string | null };

/** Each part is null when this sync could not learn it, because an older one would mislead. */
export type BandState = Pick<HealthConnection, "bandSyncAt" | "bandWear">;
export const UNKNOWN_BAND: BandState = { bandSyncAt: null, bandWear: null };
export type SyncOutcome = BandState &
  Pick<HealthConnection, "status"> & { readonly hasReadSleep: boolean };

const COLUMNS = `user_id AS userId, sealed_token AS sealedToken, status,
  last_sync_at AS lastSyncAt, band_sync_at AS bandSyncAt, band_wear AS bandWear`;

const toHealthConnection = (row: Row): HealthConnection => ({
  ...row,
  bandWear: row.bandWear === null ? null : (JSON.parse(row.bandWear) as BandWear),
});

export async function readHealthConnection(
  db: D1Database,
  userId: string,
): Promise<HealthConnection | null> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM health_connections WHERE user_id = ?`)
    .bind(userId)
    .first<Row>();
  return row && toHealthConnection(row);
}

/** An ended sign-in is left out until its owner signs in again. */
export async function listSyncable(db: D1Database): Promise<HealthConnection[]> {
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM health_connections
       WHERE status <> 'sign-in-expired' ORDER BY user_id`,
    )
    .all<Row>();
  return results.map(toHealthConnection);
}

export type HealthGrant = { readonly refreshToken: string; readonly healthUserId: string };

async function digestAccount(userId: string, healthUserId: string): Promise<string> {
  const text = new TextEncoder().encode(JSON.stringify([userId, healthUserId]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", text));
  return btoa(String.fromCodePoint(...digest));
}

/**
 * Signing in again keeps the stored days only for the same Google account, so two people's nights
 * never mix. Counts as failing until the first successful read, because `ok` needs a real time.
 */
export async function saveHealthConnection(
  config: Config,
  userId: string,
  { refreshToken, healthUserId }: HealthGrant,
): Promise<HealthConnection> {
  const sealedToken = await sealToken(config, { userId, purpose: "health" }, refreshToken);
  const account = await digestAccount(userId, healthUserId);
  const isOther = "EXISTS (SELECT 1 FROM health_connections WHERE user_id = ?1 AND account <> ?2)";
  const [, , stored] = await config.DB.batch<Row>([
    config.DB.prepare(`DELETE FROM days WHERE user_id = ?1 AND ${isOther}`).bind(userId, account),
    config.DB.prepare("DELETE FROM health_connections WHERE user_id = ?1 AND account <> ?2").bind(
      userId,
      account,
    ),
    config.DB.prepare(
      `INSERT INTO health_connections (user_id, account, sealed_token, status)
       VALUES (?, ?, ?, 'failing')
       ON CONFLICT (user_id) DO UPDATE
       SET sealed_token = excluded.sealed_token, status = excluded.status
       RETURNING ${COLUMNS}`,
    ).bind(userId, account, sealedToken),
  ]);
  const row = stored?.results[0];
  if (!row) throw new Error("The connection was not stored");
  return toHealthConnection(row);
}

/** Deletes the copied days too, since the next sign-in may be for a different Google account. */
export async function forgetHealth(db: D1Database, userId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM health_connections WHERE user_id = ?").bind(userId),
    db.prepare("DELETE FROM days WHERE user_id = ?").bind(userId),
  ]);
}

/**
 * Sleep decides the time of the last read, so one refused type does not make stored nights look
 * unread. Only touches the row while it holds the token that was used, so a reconnect is not undone.
 */
export async function recordHealthStatus(
  db: D1Database,
  used: HealthConnection,
  { status, hasReadSleep, bandSyncAt, bandWear }: SyncOutcome,
  now: number,
): Promise<void> {
  await db
    .prepare(
      `UPDATE health_connections SET status = ?, last_sync_at = ?, band_sync_at = ?, band_wear = ?
       WHERE user_id = ? AND sealed_token = ?`,
    )
    .bind(
      status,
      hasReadSleep ? now : used.lastSyncAt,
      bandSyncAt,
      bandWear && JSON.stringify(bandWear),
      used.userId,
      used.sealedToken,
    )
    .run();
}

export function toConnection(
  stored: Pick<HealthConnection, "status" | "lastSyncAt">,
): Exclude<Connection, { status: "never-connected" }> {
  const { status, lastSyncAt } = stored;
  if (status !== "ok") return { status, lastSyncAt };
  return lastSyncAt === null ? { status: "failing", lastSyncAt } : { status, lastSyncAt };
}
