import { createRequest } from "google-health/api.ts";
import { countHeartRate, saveDays } from "google-health/worker/store.ts";
import { readDays } from "google-health/worker/sync.ts";
import { readBand } from "#worker/band.ts";
import { type Config, isInvited } from "#worker/config.ts";
import { logFailure, requestAccess, statusAfter } from "#worker/google-access.ts";
import {
  type HealthConnection,
  type SyncOutcome,
  UNKNOWN_BAND,
  listSyncable,
  recordHealthStatus,
} from "#worker/health-connection.ts";

async function copyDays(
  config: Config,
  connection: HealthConnection,
  now: Date,
): Promise<SyncOutcome> {
  const { userId, sealedToken } = connection;
  const [{ access_token: accessToken }, stored] = await Promise.all([
    requestAccess(config, { userId, purpose: "health" }, sealedToken),
    countHeartRate(config.DB, userId),
  ]);
  const request = createRequest(accessToken);
  const [{ failures, hasReadSleep, ...read }, band] = await Promise.all([
    readDays(request, now, stored),
    readBand(request, now.getTime()),
  ]);
  await saveDays(config.DB, connection, read, now);
  if (failures.length > 0) console.warn("health-read-incomplete", failures.length);
  return { status: failures.length > 0 ? "failing" : "ok", hasReadSleep, ...band };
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
    return { status, hasReadSleep: false, ...UNKNOWN_BAND };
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
