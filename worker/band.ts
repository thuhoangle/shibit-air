import type { WornStretch } from "tinh-toan";
import type { Fetched, Request as GoogleRequest } from "google-health/api.ts";
import { newestSync, readTrackers } from "google-health/devices.ts";
import { readRollup } from "google-health/health.ts";
import { type RawHeartRateWindow, parseHeartRate } from "google-health/parse.ts";
import type { BandWear } from "#shared/snapshot.ts";
import { logFailure } from "#worker/google-access.ts";
import type { BandState } from "#worker/health-connection.ts";

const STEP_SECONDS = 300;
const STEP_MS = STEP_SECONDS * 1000;
const CHECKED_MS = 36 * 3_600_000;
/** Without this, a heart rate from the phone or another app would look like a worn band. */
const BAND_ONLY = "users/me/dataSourceFamilies/google-wearables";

/** The person may refuse this one permission, so nothing else depends on the answer. */
async function readSyncTime(request: GoogleRequest): Promise<number | null> {
  const { items } = await readTrackers(request);
  const at = Date.parse(newestSync(items) ?? "");
  return Number.isNaN(at) ? null : at;
}

/** A single step without a reading does not split a stretch. */
function toStretches(windows: Fetched<RawHeartRateWindow>["items"]): WornStretch[] {
  const stretches: [start: number, end: number][] = [];
  for (const { startTime } of parseHeartRate(windows)) {
    const start = Date.parse(startTime);
    const last = stretches.at(-1);
    if (last && start - last[1] <= STEP_MS) last[1] = start + STEP_MS;
    else stretches.push([start, start + STEP_MS]);
  }
  return stretches;
}

/** Google leaves out the steps without a reading, and only their times are kept. */
async function readWear(request: GoogleRequest, now: number): Promise<BandWear | null> {
  const end = Math.floor(now / STEP_MS) * STEP_MS;
  const checkedFrom = end - CHECKED_MS;
  const windows = await readRollup<RawHeartRateWindow>(request, "heart-rate/dataPoints:rollUp", {
    range: {
      startTime: new Date(checkedFrom).toISOString(),
      endTime: new Date(end).toISOString(),
    },
    windowSize: `${STEP_SECONDS}s`,
    dataSourceFamily: BAND_ONLY,
  });
  return windows.status === "error" ? null : { checkedFrom, worn: toStretches(windows.items) };
}

async function orUnknown<T>(reading: Promise<T>): Promise<T | null> {
  try {
    return await reading;
  } catch (error) {
    logFailure("band-unread", error);
    return null;
  }
}

/**
 * Only explains a missing night, so a failure here never spoils the sync. The sync time comes
 * first: read together, a band that sends its data in between would look synced but not worn.
 */
export async function readBand(request: GoogleRequest, now: number): Promise<BandState> {
  const bandSyncAt = await orUnknown(readSyncTime(request));
  const bandWear = await orUnknown(readWear(request, now));
  return { bandSyncAt, bandWear };
}
