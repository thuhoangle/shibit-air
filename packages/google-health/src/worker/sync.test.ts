// @vitest-environment node
import { expect, test } from "vitest";
import { type Request as GoogleRequest, createRequest } from "google-health/api.ts";
import type { RawSleepPoint } from "google-health/parse.ts";
import type { Day } from "google-health/worker/day.ts";
import { countHeartRate, saveDays } from "google-health/worker/store.ts";
import { readDays } from "google-health/worker/sync.ts";
import { createFakeD1 } from "#worker/fake-d1.ts";

const NOW = new Date("2026-03-10T01:00:00Z");
const USER = "anna@example.test";
const HEART_RATE = "heart-rate/dataPoints:rollUp";
const SLEEP = "sleep/dataPoints:reconcile";
const HRV = "daily-heart-rate-variability/dataPoints";

/** Invented record in Vietnamese local time. */
function sleepPoint(
  startTime: string,
  endTime: string,
  metadata: NonNullable<RawSleepPoint["sleep"]["metadata"]> = { mainSleep: true, processed: true },
): RawSleepPoint {
  const interval = { startTime, endTime, startUtcOffset: "25200s", endUtcOffset: "25200s" };
  const stagesSummary = [{ type: "DEEP", minutes: "50" }];
  const summary = { minutesAsleep: "200", minutesAwake: "12", stagesSummary };
  return { sleep: { interval, type: "STAGES", metadata, summary } };
}

const march = (day: number) => ({ year: 2026, month: 3, day });
const minute = (startTime: string, min: number, avg: number, max: number) => ({
  startTime,
  heartRate: { beatsPerMinuteMin: min, beatsPerMinuteAvg: avg, beatsPerMinuteMax: max },
});

/** One night split in two and a nap, all on the same local date. */
const responses: Readonly<Record<string, unknown>> = {
  [SLEEP]: {
    dataPoints: [
      sleepPoint("2026-03-10T06:00:00Z", "2026-03-10T06:40:00Z", { nap: true, processed: true }),
      sleepPoint("2026-03-09T20:10:00Z", "2026-03-09T20:14:00Z"),
      sleepPoint("2026-03-09T15:30:00Z", "2026-03-09T19:20:00Z", { processed: true }),
    ],
  },
  [HRV]: {
    dataPoints: [
      {
        dailyHeartRateVariability: {
          date: march(10),
          averageHeartRateVariabilityMilliseconds: 41.26,
        },
      },
    ],
  },
  "daily-resting-heart-rate/dataPoints": {
    dataPoints: [{ dailyRestingHeartRate: { date: march(10), beatsPerMinute: "58" } }],
  },
  "daily-oxygen-saturation/dataPoints": {
    dataPoints: [{ dailyOxygenSaturation: { date: march(9), averagePercentage: 96.4 } }],
  },
  "steps/dataPoints:dailyRollUp": {
    rollupDataPoints: [
      { civilStartTime: { date: march(10) }, steps: { countSum: "0" } },
      { civilStartTime: { date: march(9) } },
      { civilStartTime: { date: march(8) }, steps: { countSum: "7421" } },
    ],
  },
  [HEART_RATE]: {
    rollupDataPoints: [
      minute("2026-03-09T20:11:00Z", 51, 53, 57),
      minute("2026-03-09T20:10:00Z", 55, 59, 64),
    ],
  },
};

const threeNights = {
  [SLEEP]: {
    dataPoints: [
      sleepPoint("2026-02-27T16:00:00Z", "2026-02-27T16:03:00Z"),
      sleepPoint("2026-03-04T16:00:00Z", "2026-03-04T16:03:00Z"),
      sleepPoint("2026-03-09T20:10:00Z", "2026-03-09T20:13:00Z"),
    ],
  },
};
const REFUSED = Response.json(
  { error: { status: "PERMISSION_DENIED", message: "private detail" } },
  { status: 403 },
);

function createGoogle(overrides: Readonly<Record<string, unknown>> = {}) {
  const calls: string[] = [];
  const answer = async (input: unknown, init?: RequestInit) => {
    const type = new URL(String(input)).pathname.replace("/v4/users/me/dataTypes/", "");
    calls.push(type);
    const reply = overrides[type] ?? responses[type] ?? {};
    if (reply instanceof Response) return reply.clone();
    if (type !== HEART_RATE) return Response.json(reply);
    const { range } = JSON.parse(String(init?.body));
    const { rollupDataPoints } = reply as { rollupDataPoints: { startTime: string }[] };
    const isInside = ({ startTime }: { startTime: string }) =>
      startTime >= range.startTime && startTime < range.endTime;
    return Response.json({ rollupDataPoints: rollupDataPoints.filter(isInside) });
  };
  const request: GoogleRequest = createRequest("token", answer as typeof fetch, async () => {});
  return { request, calls };
}

function createStore() {
  const { db, sqlite } = createFakeD1();
  const signedIn = { userId: USER, sealedToken: "sealed" };
  sqlite
    .prepare(
      "INSERT INTO health_connections (user_id, account, sealed_token, status) VALUES (?, 'account', ?, 'ok')",
    )
    .run(signedIn.userId, signedIn.sealedToken);
  const run = async (request: GoogleRequest): Promise<string[]> => {
    const {
      failures,
      hasReadSleep: _,
      ...read
    } = await readDays(request, NOW, await countHeartRate(db, USER));
    await saveDays(db, signedIn, read, NOW);
    return failures;
  };
  const stored = (): Map<string, Day> => {
    const rows = sqlite.prepare("SELECT date, data FROM days ORDER BY date").all();
    return new Map(rows.map((row) => [String(row["date"]), JSON.parse(String(row["data"]))]));
  };
  const datesWith = (field: keyof Day["summary"]): string[] =>
    [...stored()].filter(([, { summary }]) => field in summary).map(([date]) => date);
  return { run, stored, datesWith };
}

test("stores a day under the local wake date, without inventing missing values", async () => {
  const { run, stored } = createStore();
  expect(await run(createGoogle().request)).toEqual([]);
  expect([...stored().keys()]).toEqual(["2026-03-08", "2026-03-10"]);
  expect(stored().get("2026-03-08")?.summary).toEqual({ steps: 7421 });
  const { summary, detail } = stored().get("2026-03-10") ?? { summary: {}, detail: {} };
  expect(summary).toMatchObject({
    spo2Percent: 96.4,
    restingHeartRate: 58,
    steps: 0,
    sleepingHeartRate: { min: 51, avg: 56, max: 64 },
  });
  expect(summary.sleep?.map(({ start }) => start)).toEqual([
    "2026-03-09T22:30",
    "2026-03-10T03:10",
    "2026-03-10T13:00",
  ]);
  expect(detail.sleepPoints).toHaveLength(3);
  expect(detail.heartRate?.find(({ start }) => start === "2026-03-10T03:10")?.bpm).toEqual([
    59,
    53,
    null,
    null,
  ]);
});

test("recovers older nights after a first run in which sleep failed", async () => {
  const { run, datesWith } = createStore();
  expect(await run(createGoogle({ [SLEEP]: REFUSED }).request)).toHaveLength(1);
  expect(datesWith("sleep")).toEqual([]);
  await run(createGoogle(threeNights).request);
  expect(datesWith("sleep")).toEqual(["2026-02-27", "2026-03-04", "2026-03-10"]);
});

const OXYGEN = "daily-oxygen-saturation/dataPoints";
const oxygen = (day: number, averagePercentage: number) => ({
  dailyOxygenSaturation: { date: march(day), averagePercentage },
});

test("a refused sleep read leaves stored blood oxygen on its own nights", async () => {
  const { run, stored } = createStore();
  const google = {
    [SLEEP]: {
      dataPoints: [
        sleepPoint("2026-03-07T16:00:00Z", "2026-03-07T23:00:00Z"),
        sleepPoint("2026-03-08T16:00:00Z", "2026-03-08T23:00:00Z"),
      ],
    },
    [OXYGEN]: { dataPoints: [oxygen(7, 95.1), oxygen(8, 97.2)] },
  };
  const values = () => [...stored()].map(([date, { summary }]) => [date, summary.spo2Percent]);
  await run(createGoogle(google).request);
  const before = values();
  expect(before).toContainEqual(["2026-03-08", 95.1]);
  expect(before).toContainEqual(["2026-03-09", 97.2]);
  expect(await run(createGoogle({ ...google, [SLEEP]: REFUSED }).request)).toHaveLength(1);
  expect(values()).toEqual(before);
});

test("leaves out blood oxygen when two nights ended on the same UTC date", async () => {
  const { run, datesWith } = createStore();
  const lateThenEarly = [
    sleepPoint("2026-03-07T17:00:00Z", "2026-03-08T00:20:00Z"),
    sleepPoint("2026-03-08T16:00:00Z", "2026-03-08T23:40:00Z"),
    sleepPoint("2026-03-09T16:00:00Z", "2026-03-09T23:40:00Z"),
  ];
  const dataPoints = [oxygen(8, 91), oxygen(9, 96.4)];
  await run(
    createGoogle({ [SLEEP]: { dataPoints: lateThenEarly }, [OXYGEN]: { dataPoints } }).request,
  );
  expect(datesWith("sleep")).toEqual(["2026-03-08", "2026-03-09", "2026-03-10"]);
  expect(datesWith("spo2Percent")).toEqual(["2026-03-10"]);
});

test("skips blood oxygen that no sleep session explains", async () => {
  const { run, stored, datesWith } = createStore();
  await run(createGoogle({ [OXYGEN]: { dataPoints: [oxygen(4, 93), oxygen(9, 96.4)] } }).request);
  expect(datesWith("spo2Percent")).toEqual(["2026-03-10"]);
  expect(stored().get("2026-03-10")?.summary.spo2Percent).toBe(96.4);
});

test("fills older nights' heart rate one per run, past a night with no readings", async () => {
  const { run, stored, datesWith } = createStore();
  const { request, calls } = createGoogle(threeNights);
  const heartRateCalls = () => calls.filter((type) => type === HEART_RATE).length;
  await run(request);
  expect(heartRateCalls()).toBe(2);
  await run(request);
  expect(heartRateCalls()).toBe(4);
  await run(request);
  expect(heartRateCalls()).toBe(5);
  expect(stored().get("2026-02-27")?.detail.heartRate).toEqual([
    { start: "2026-02-27T23:00", bpm: [null, null, null] },
  ]);
  expect(datesWith("sleepingHeartRate")).toEqual(["2026-03-10"]);
});

test("keeps stored values when a later read fails or leaves them out", async () => {
  const { run, stored } = createStore();
  await run(createGoogle().request);
  const before = stored();
  const later = createGoogle({ [HEART_RATE]: REFUSED, [HRV]: {} });
  expect(await run(later.request)).toEqual(["heart-rate: HTTP 403 PERMISSION_DENIED"]);
  expect(stored()).toEqual(before);
});

test("saves what worked and names the failure without its details", async () => {
  const { run, stored } = createStore();
  const failures = await run(createGoogle({ [OXYGEN]: REFUSED }).request);
  expect(failures).toEqual(["daily-oxygen-saturation: HTTP 403 PERMISSION_DENIED"]);
  expect(stored().get("2026-03-10")?.summary.restingHeartRate).toBe(58);
});
