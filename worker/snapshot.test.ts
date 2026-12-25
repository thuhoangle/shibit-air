// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sleepPoint, stamp, storeDay } from "#worker/health-fixtures.ts";
import { ANNA, BINH, callAs, createApp, snapshotOf, stubNetwork } from "#worker/test-helpers.ts";

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-26T01:00:00Z"), toFake: ["Date"] });
  stubNetwork();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const DATE = "2026-12-25";
const night = (options = {}) => sleepPoint("2026-12-25T00:30", "2026-12-25T07:30", options);
const steady = (length: number, bpm = 60) => Array<number | null>(length).fill(bpm);

test("turns a stored night into a snapshot", async () => {
  const { config, sqlite } = createApp();
  storeDay(sqlite, ANNA, DATE, {
    summary: {
      hrvMs: 41.3,
      restingHeartRate: 58,
      breathsPerMinute: 14.2,
      sleepSkinTemperatureCelsius: 34.1,
      spo2Percent: 96.4,
      steps: 0,
    },
    sleepPoints: [night({ minutesAsleep: 391, stages: [["LIGHT", 0, 420]] })],
  });
  const snapshot = await snapshotOf(ANNA, config);
  const only = (value: number) => [{ date: DATE, value }];
  expect(snapshot).toMatchObject({
    source: "real",
    sampleNow: null,
    timeZone: "Asia/Ho_Chi_Minh",
    healthConnection: { status: "never-connected" },
    daily: {
      hrv: only(41.3),
      restingHeartRate: only(58),
      breathingRate: only(14.2),
      sleepTemperature: only(34.1),
    },
    oxygen: only(96.4),
    steps: only(0),
    hourlySteps: null,
    activeMinutes: null,
    workouts: null,
    calendars: [],
    busyTimes: [],
  });
  expect(snapshot.sleep).toEqual([
    {
      id: "sleep-2026-12-25T00:30",
      start: stamp("2026-12-25T00:30"),
      end: stamp("2026-12-25T07:30"),
      minutesAsleep: 391,
      processed: true,
    },
  ]);
});

test("one person's nights never appear in another's snapshot", async () => {
  const { config, sqlite } = createApp();
  storeDay(sqlite, BINH, DATE, {
    summary: { hrvMs: 50, steps: 900 },
    sleepPoints: [night({ stages: [["AWAKE", 10, 30]] })],
    heartRate: [{ start: "2026-12-25T00:30", bpm: steady(20) }],
  });
  const own = await snapshotOf(ANNA, config);
  expect([own.sleep, own.nightDetails, own.daily.hrv, own.steps]).toEqual([[], [], [], []]);
  expect((await snapshotOf(BINH, config)).nightDetails).toHaveLength(1);
});

test("values that are missing stay missing instead of becoming 0", async () => {
  const { config, sqlite } = createApp();
  storeDay(sqlite, ANNA, DATE, { sleepPoints: [night({ minutesAsleep: null })] });
  storeDay(sqlite, ANNA, "2026-12-24", { summary: { steps: 5000 } });
  const snapshot = await snapshotOf(ANNA, config);
  expect(snapshot.sleep.map(({ minutesAsleep }) => minutesAsleep)).toEqual([null]);
  expect(snapshot.nightDetails).toEqual([
    {
      date: DATE,
      longestAwake: null,
      lowestHeartRateAt: null,
      stages: null,
      stageMinutes: null,
      heartRate: null,
    },
  ]);
  expect(snapshot.oxygen).toEqual([]);
  expect(Object.values(snapshot.daily)).toEqual([[], [], [], []]);
  expect(snapshot.steps).toEqual([{ date: "2026-12-24", value: 5000 }]);
});

test.each([null, 0, 9999])(
  "works out the sleep time from the stages when Google reports %s",
  async (minutesAsleep) => {
    const { config, sqlite } = createApp();
    const stages = [
      ["LIGHT", 0, 200],
      ["AWAKE", 200, 220],
      ["REM", 220, 420],
    ];
    storeDay(sqlite, ANNA, DATE, { sleepPoints: [night({ minutesAsleep, stages })] });
    expect((await snapshotOf(ANNA, config)).sleep[0]?.minutesAsleep).toBe(400);
  },
);

test("a night Google is still working on is marked as such", async () => {
  const { config, sqlite } = createApp();
  storeDay(sqlite, ANNA, DATE, { sleepPoints: [night({ processed: false })] });
  expect((await snapshotOf(ANNA, config)).sleep[0]?.processed).toBe(false);
});

test("finds the longest time awake and the lowest heart rate, ignoring a stray minute", async () => {
  const { config, sqlite } = createApp();
  const bpm = steady(420);
  bpm[50] = 30;
  bpm.fill(52, 200, 205);
  const stages = [
    ["AWAKE", 30, 34],
    ["AWAKE", 120, 131],
    ["LIGHT", 131, 420],
  ];
  storeDay(sqlite, ANNA, DATE, {
    sleepPoints: [night({ stages })],
    heartRate: [{ start: "2026-12-25T00:30", bpm }],
  });
  const [detail] = (await snapshotOf(ANNA, config)).nightDetails;
  expect(detail?.longestAwake).toEqual({ start: stamp("2026-12-25T02:30"), minutes: 11 });
  const lowestAt = detail?.lowestHeartRateAt?.at ?? 0;
  expect(lowestAt).toBeGreaterThanOrEqual(stamp("2026-12-25T03:50").at);
  expect(lowestAt).toBeLessThan(stamp("2026-12-25T03:55").at);
});

test("reads a night in parts that are stored on two dates and in any order", async () => {
  const { config, sqlite } = createApp();
  storeDay(sqlite, ANNA, "2026-12-24", {
    sleepPoints: [sleepPoint("2026-12-24T21:00", "2026-12-24T23:30")],
    heartRate: [{ start: "2026-12-24T21:00", bpm: steady(150, 55) }],
  });
  storeDay(sqlite, ANNA, DATE, {
    sleepPoints: [
      sleepPoint("2026-12-25T00:20", "2026-12-25T03:00", { stages: [["AWAKE", 60, 70]] }),
      sleepPoint("2026-12-25T03:40", "2026-12-25T07:00"),
    ],
    heartRate: [
      { start: "2026-12-25T03:40", bpm: steady(200, 50) },
      { start: "2026-12-25T00:20", bpm: steady(160, 58) },
    ],
  });
  expect((await snapshotOf(ANNA, config)).nightDetails).toMatchObject([
    {
      date: DATE,
      longestAwake: { start: stamp("2026-12-24T23:30"), minutes: 50 },
      lowestHeartRateAt: stamp("2026-12-25T03:42"),
    },
  ]);
});

test("does not guess a heart rate time from a series that fits no session", async () => {
  const { config, sqlite } = createApp();
  storeDay(sqlite, ANNA, DATE, {
    sleepPoints: [night()],
    heartRate: [{ start: "2026-12-25T00:10", bpm: steady(420) }],
  });
  expect((await snapshotOf(ANNA, config)).nightDetails[0]?.lowestHeartRateAt).toBeNull();
});

test("sends about three months of nights and details for the last month", async () => {
  const { config, sqlite } = createApp();
  const dates = ["2026-09-20", "2026-09-26", "2026-11-20", "2026-11-26"];
  for (const date of dates) {
    storeDay(sqlite, ANNA, date, { sleepPoints: [sleepPoint(`${date}T00:30`, `${date}T07:00`)] });
  }
  const { sleep, nightDetails } = await snapshotOf(ANNA, config);
  expect(sleep.map(({ id }) => id.slice(6, 16))).toEqual(dates.slice(1));
  expect(nightDetails.map(({ date }) => date)).toEqual(["2026-11-26"]);
});

test("uses the phone's time zone and refuses one that does not exist", async () => {
  const { config } = createApp();
  const get = (timeZone: string) =>
    callAs(ANNA, config, `GET /api/snapshot?${new URLSearchParams({ timeZone })}`);
  expect(await (await get("Europe/Paris")).json()).toMatchObject({ timeZone: "Europe/Paris" });
  const refusals = await Promise.all(["Mars/Base", "+07:00", ""].map(get));
  expect(refusals.map(({ status }) => status)).toEqual([400, 400, 400]);
});
