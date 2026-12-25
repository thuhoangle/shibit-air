import { describe, expect, it } from "vitest";
import { readDaily, readSleep, readWorkouts } from "./google.ts";
import { localDate } from "./time.ts";

const interval = {
  startTime: "2026-12-23T16:45:00Z",
  startUtcOffset: "25200s",
  endTime: "2026-12-24T00:00:00.123456789Z",
  endUtcOffset: "25200s",
};
const stage = (startTime: string, endTime: string, type: string) => ({ startTime, endTime, type });

function sleepPoint(sleep: Record<string, unknown>): Record<string, unknown> {
  return { dataPointName: "sleep-1", sleep: { interval, ...sleep } };
}

describe("readSleep", () => {
  it("reads string numbers, offsets and the reconcile record name", () => {
    const { records, rejected } = readSleep([
      sleepPoint({ summary: { minutesAsleep: "407" }, metadata: { processed: false } }),
    ]);
    expect(rejected).toEqual([]);
    expect(records[0]).toMatchObject({ id: "sleep-1", minutesAsleep: 407, processed: false });
    expect(records[0]?.end.offsetMinutes).toBe(420);
    expect(records[0] && localDate(records[0].end)).toBe("2026-12-24");
  });

  it("adds up sleeping stages when the summary is absent", () => {
    const stages = [
      stage("2026-12-23T17:00:00Z", "2026-12-23T18:00:00Z", "LIGHT"),
      stage("2026-12-23T18:00:00Z", "2026-12-23T18:30:00Z", "AWAKE"),
      stage("2026-12-23T18:30:00Z", "2026-12-23T19:00:00Z", "REM"),
      stage("2026-12-23T19:00:00Z", "2026-12-23T19:10:00Z", "RESTLESS"),
    ];
    expect(readSleep([sleepPoint({ stages })]).records[0]?.minutesAsleep).toBe(90);
  });

  it.each([
    {},
    { summary: { minutesAsleep: "0" } },
    { summary: {} },
    { stages: [] },
    { summary: { minutesAsleep: "9999" } },
  ])("reports unknown sleep time as null, not zero: %j", (sleep) => {
    expect(readSleep([sleepPoint(sleep)]).records[0]).toMatchObject({
      minutesAsleep: null,
      processed: null,
    });
  });

  it("keeps good records and lists each bad one with a reason", () => {
    const withInterval = (changes: Record<string, unknown>) =>
      sleepPoint({ interval: { ...interval, ...changes } });
    const { records, rejected } = readSleep([
      null,
      { sleep: "x" },
      withInterval({ startTime: "2026" }),
      withInterval({ endUtcOffset: undefined }),
      withInterval({ endUtcOffset: "999999s" }),
      withInterval({ endTime: interval.startTime }),
      withInterval({ endTime: "2026-12-29T00:00:00Z" }),
      sleepPoint({ summary: { minutesAsleep: "400" } }),
    ]);
    expect(records).toHaveLength(1);
    expect(rejected.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(rejected[3]?.reason).toContain("endUtcOffset");
  });

  it("treats an absent list as empty but refuses a whole response", () => {
    expect(readSleep(undefined)).toEqual({ records: [], rejected: [] });
    expect(() => readSleep({ dataPoints: [] })).toThrow(/dataPoints/);
  });
});

describe("readWorkouts", () => {
  it("reads the type and interval, and builds an id when none is given", () => {
    const { records } = readWorkouts([{ exercise: { interval, exerciseType: "RUNNING" } }]);
    expect(records[0]).toMatchObject({ type: "RUNNING", start: { offsetMinutes: 420 } });
    expect(records[0]?.id).toMatch(/^\d+-\d+$/);
  });
});

const read = (measure: Parameters<typeof readDaily>[0], point: unknown) =>
  readDaily(measure, [point]).records;
const heartRatePoint = (day: number, beatsPerMinute?: string) => ({
  dailyRestingHeartRate: { date: { year: 2026, month: 2, day }, beatsPerMinute },
});

describe("readDaily", () => {
  const date = { year: 2026, month: 3, day: 4 };

  it("finds the right field for every measure", () => {
    expect(
      read("restingHeartRate", { dailyRestingHeartRate: { date, beatsPerMinute: "57" } }),
    ).toEqual([{ date: "2026-03-04", value: 57 }]);
    expect(
      read("hrv", {
        dailyHeartRateVariability: { date, averageHeartRateVariabilityMilliseconds: 35.2 },
      }),
    ).toEqual([{ date: "2026-03-04", value: 35.2 }]);
    expect(
      read("breathingRate", { dailyRespiratoryRate: { date, breathsPerMinute: 14.5 } }),
    ).toEqual([{ date: "2026-03-04", value: 14.5 }]);
    expect(
      read("sleepTemperature", {
        dailySleepTemperatureDerivations: { date, nightlyTemperatureCelsius: 34.12 },
      }),
    ).toEqual([{ date: "2026-03-04", value: 34.12 }]);
  });

  it("rejects impossible dates and missing or zero values", () => {
    const { records, rejected } = readDaily("restingHeartRate", [
      heartRatePoint(30, "57"),
      heartRatePoint(1),
      heartRatePoint(2, "0"),
      heartRatePoint(3, ""),
    ]);
    expect(records).toEqual([]);
    expect(rejected).toHaveLength(4);
  });
});
