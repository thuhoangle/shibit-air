import { createSample } from "#shared/sample.ts";
import { DEFAULT_SETTINGS } from "#shared/settings.ts";
import type { Snapshot } from "#shared/snapshot.ts";
import type { Config } from "#worker/config.ts";
import { readRecords, recordOwner } from "#worker/records.ts";
import { applySwitches, readSampleSwitches } from "#worker/sample-calendars.ts";
import { overlaySample } from "#worker/sample-overlay.ts";

export type SnapshotQuery = {
  readonly userId: string;
  readonly timeZone: string;
};

async function readReal(config: Config, { userId, timeZone }: SnapshotQuery): Promise<Snapshot> {
  const records = await readRecords(config.DB, userId);
  return {
    source: "real",
    sampleNow: null,
    timeZone,
    healthConnection: { status: "never-connected" },
    sleep: [],
    nightDetails: [],
    daily: { hrv: [], restingHeartRate: [], breathingRate: [], sleepTemperature: [] },
    oxygen: [],
    steps: [],
    hourlySteps: null,
    activeMinutes: null,
    workouts: null,
    calendars: [],
    busyTimes: [],
    ...records,
    settings: records.settings ?? DEFAULT_SETTINGS,
  };
}

async function readSample({ DB }: Config, userId: string, owner: string): Promise<Snapshot> {
  const [records, switches] = await Promise.all([
    readRecords(DB, owner),
    readSampleSwitches(DB, userId),
  ]);
  const sample = createSample();
  return overlaySample({ ...sample, ...applySwitches(sample, switches) }, records);
}

export async function readSnapshot(config: Config, query: SnapshotQuery): Promise<Snapshot> {
  const owner = recordOwner(config, query.userId);
  return config.DATA_SOURCE === "sample"
    ? readSample(config, query.userId, owner)
    : readReal(config, query);
}
