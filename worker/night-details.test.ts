// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sleepPoint, stamp, storeDay } from "#worker/health-fixtures.ts";
import { ANNA, createApp, snapshotOf, stubNetwork } from "#worker/test-helpers.ts";

const DATE = "2026-12-25";
type StoredDay = Parameters<typeof storeDay>[3];

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-26T01:00:00Z"), toFake: ["Date"] });
  stubNetwork();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function detailsOf(days: Readonly<Record<string, StoredDay>>) {
  const { config, sqlite } = createApp();
  for (const [date, day] of Object.entries(days)) storeDay(sqlite, ANNA, date, day);
  return (await snapshotOf(ANNA, config)).nightDetails;
}

const lightNight = (date: string): StoredDay => ({
  sleepPoints: [sleepPoint(`${date}T00:30`, `${date}T04:30`, { stages: [["LIGHT", 0, 240]] })],
});
const readings = (length: number, bpm: number) => Array<number | null>(length).fill(bpm);
const stage = (name: string, start: string, end: string) => ({
  name,
  start: stamp(start).at,
  end: stamp(end).at,
});

/** Two parts across midnight, 20 minutes apart. */
const evening = sleepPoint("2026-12-24T23:00", "2026-12-25T00:30", {
  stages: [
    ["LIGHT", 0, 30],
    ["DEEP", 30, 90],
  ],
});
const morning = sleepPoint("2026-12-25T00:50", "2026-12-25T04:15", {
  stages: [
    ["REM", 0, 45],
    ["AWAKE", 45, 50],
    ["LIGHT", 50, 205],
  ],
});

test("joins the stages of a night in two parts across midnight, with the gap awake", async () => {
  const [detail] = await detailsOf({ [DATE]: { sleepPoints: [morning, evening] } });
  expect(detail?.stageMinutes).toEqual({ deep: 60, rem: 45, light: 185, awake: 25 });
  expect(detail?.stages).toEqual([
    stage("light", "2026-12-24T23:00", "2026-12-24T23:30"),
    stage("deep", "2026-12-24T23:30", "2026-12-25T00:30"),
    stage("awake", "2026-12-25T00:30", "2026-12-25T00:50"),
    stage("rem", "2026-12-25T00:50", "2026-12-25T01:35"),
    stage("awake", "2026-12-25T01:35", "2026-12-25T01:40"),
    stage("light", "2026-12-25T01:40", "2026-12-25T04:15"),
  ]);
});

test("averages the heart rate in ten-minute steps from start to end, across both parts", async () => {
  const early = [...readings(10, 60), ...readings(5, 50), ...readings(5, 53), ...readings(70, 58)];
  const late = [...readings(200, 55), null, null, 57, 57, 58];
  const [detail] = await detailsOf({
    [DATE]: {
      sleepPoints: [evening, morning],
      heartRate: [
        { start: "2026-12-25T00:50", bpm: late },
        { start: "2026-12-24T23:00", bpm: early },
      ],
    },
  });
  expect(detail?.heartRate).toEqual({
    start: stamp("2026-12-24T23:00"),
    stepMinutes: 10,
    bpm: [60, 51.5, ...readings(7, 58), null, null, ...readings(20, 55), 57.3],
  });
});

test("steps without readings are null, and so is a night without any", async () => {
  const sleepPoints = [sleepPoint("2026-12-25T00:30", "2026-12-25T01:00")];
  const start = "2026-12-25T00:30";
  const bpm = [...readings(10, 60), ...Array<null>(10).fill(null), ...readings(10, 62)];
  const [some] = await detailsOf({ [DATE]: { sleepPoints, heartRate: [{ start, bpm }] } });
  expect(some?.heartRate?.bpm).toEqual([60, null, 62]);
  const empty = [{ start, bpm: Array<null>(30).fill(null) }];
  const [none] = await detailsOf({ [DATE]: { sleepPoints, heartRate: empty } });
  expect(none?.heartRate).toBeNull();
});

test.each([
  ["has no stages", []],
  ["is a classic record", [["ASLEEP", 0, 200] as const, ["AWAKE", 200, 205] as const]],
])("gives no stage numbers when one part %s", async (_, stages) => {
  const classic = sleepPoint("2026-12-25T00:50", "2026-12-25T04:15", { stages });
  const [detail] = await detailsOf({ [DATE]: { sleepPoints: [evening, classic] } });
  expect(detail).toMatchObject({ stages: null, stageMinutes: null });
  expect(detail?.longestAwake).toEqual({ start: stamp("2026-12-25T00:30"), minutes: 20 });
});

test("sends the stage order for the latest night only", async () => {
  const details = await detailsOf({
    "2026-12-24": lightNight("2026-12-24"),
    [DATE]: lightNight(DATE),
  });
  expect(details.map(({ stages }) => stages?.length ?? null)).toEqual([null, 1]);
  expect(details.map(({ stageMinutes }) => stageMinutes?.light)).toEqual([240, 240]);
});

test("counts a stretch reported by two overlapping parts once", async () => {
  const first = sleepPoint("2026-12-25T00:00", "2026-12-25T03:00", {
    stages: [["LIGHT", 0, 180]],
  });
  const second = sleepPoint("2026-12-25T02:30", "2026-12-25T05:00", {
    stages: [["REM", 0, 150]],
  });
  const [detail] = await detailsOf({ [DATE]: { sleepPoints: [first, second] } });
  expect(detail?.stageMinutes).toEqual({ deep: 0, rem: 120, light: 180, awake: 0 });
});
