import { type Request as GoogleRequest, createRequest } from "google-health/api.ts";
import { newestSync, readTrackers } from "google-health/devices.ts";
import { countHeartRate, saveDays } from "google-health/worker/store.ts";
import { readDays } from "google-health/worker/sync.ts";
import { type Config, isInvited } from "#worker/config.ts";
import { logFailure, requestAccessToken, statusAfter } from "#worker/google-access.ts";
import {
  type HealthConnection,
  type SyncOutcome,
  listSyncable,
  recordHealthStatus,
} from "#worker/health-connection.ts";

/** The person may refuse this one permission, so nothing else depends on the answer. */
async function readBandSync(request: GoogleRequest): Promise<number | null> {
  try {
    const { items } = await readTrackers(request);
    const at = Date.parse(newestSync(items) ?? "");
    return Number.isNaN(at) ? null : at;
  } catch (error) {
    logFailure("band-sync-unread", error);
    return null;
  }
}

async function copyDays(
  config: Config,
  connection: HealthConnection,
  now: Date,
): Promise<SyncOutcome> {
  const { userId, sealedToken } = connection;
  const [accessToken, stored] = await Promise.all([
    requestAccessToken(config, { userId, purpose: "health" }, sealedToken),
    countHeartRate(config.DB, userId),
  ]);
  const request = createRequest(accessToken);
  const [{ failures, hasReadSleep, ...read }, bandSyncAt] = await Promise.all([
    readDays(request, now, stored),
    readBandSync(request),
  ]);
  await saveDays(config.DB, connection, read, now);
  if (failures.length > 0) console.warn("health-read-incomplete", failures.length);
  return { status: failures.length > 0 ? "failing" : "ok", hasReadSleep, bandSyncAt };
}

export async function syncHealth(
  config: Config,
  connection: HealthConnection,
  now: Date,
): Promise<void> {
  const outcome = await copyDays(config, connection, now).catch((error: unknown): SyncOutcome => {
    logFailure("health-read-failed", error);
    const isExpired = statusAfter(error) === "sign-in-expired";
    const status = isExpired ? "sign-in-expired" : "failing";
    return { status, hasReadSleep: false, bandSyncAt: null };
  });
  await recordHealthStatus(config.DB, connection, outcome, now.getTime());
}

export async function syncEveryone(config: Config, now: Date): Promise<void> {
  if (config.DATA_SOURCE === "sample") return;
  const connections = await listSyncable(config.DB);
  const invited = connections.filter(({ userId }) => isInvited(config, userId));
  const results = await Promise.allSettled(
    invited.map((connection) => syncHealth(config, connection, now)),
  );
  const unrecorded = results.filter(({ status }) => status === "rejected").length;
  if (unrecorded > 0) throw new Error(`${unrecorded} sync results could not be recorded`);
}
