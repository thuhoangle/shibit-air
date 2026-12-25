// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Config } from "#worker/config.ts";
import { saveHealthConnection } from "#worker/health-connection.ts";
import { sleepPoint } from "#worker/health-fixtures.ts";
import {
  ANNA,
  BINH,
  GOOGLE_DEVICES,
  GOOGLE_HEALTH,
  GOOGLE_TOKEN,
  callAs,
  captureLogs,
  createApp,
  formOf,
  refused,
  runCron,
  snapshotOf,
  stubNetwork,
} from "#worker/test-helpers.ts";
import type { Outgoing } from "#worker/test-helpers.ts";

const NOW = Date.parse("2026-12-26T01:00:00Z");
const HOUR_MS = 3_600_000;
let logs: string[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  logs = captureLogs();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const connect = (config: Config, userId: string) =>
  saveHealthConnection(config, userId, {
    refreshToken: `refresh-${userId}`,
    healthUserId: `google-${userId}`,
  });
const refreshTokenOf = (call: Outgoing) => formOf(call).get("refresh_token");
const grant = (call: Outgoing) => ({ access_token: `access-${refreshTokenOf(call)}` });
const grantAllBut = (userId: string, error: string) => (call: Outgoing) =>
  refreshTokenOf(call) === `refresh-${userId}` ? refused(error) : grant(call);
const usedTokens = (calls: readonly Outgoing[]) =>
  calls
    .filter(({ url }) => url.href === GOOGLE_TOKEN)
    .map(refreshTokenOf)
    .toSorted();
const healthOf = async (userId: string, config: Config) =>
  (await snapshotOf(userId, config)).healthConnection;

const SLEEP = `${GOOGLE_HEALTH}sleep/dataPoints:reconcile`;
const nights = {
  dataPoints: [sleepPoint("2026-12-25T00:30", "2026-12-25T07:30", { minutesAsleep: 391 })],
};
const google = {
  [GOOGLE_DEVICES]: () => ({}),
  [GOOGLE_HEALTH]: () => ({}),
  [SLEEP]: () => nights,
  [GOOGLE_TOKEN]: grant,
};

const daysOf = (sqlite: ReturnType<typeof createApp>["sqlite"]) =>
  sqlite.prepare("SELECT user_id, date FROM days").all();

const isAnna = ({ init }: Outgoing): boolean =>
  new Headers(init?.headers).get("Authorization") === `Bearer access-refresh-${ANNA}`;
const unreachable = () => {
  throw new TypeError("network down");
};

test("copies each person's days with their own sign-in", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  await connect(config, BINH);
  const calls = stubNetwork({ ...google, [SLEEP]: (call) => (isAnna(call) ? nights : {}) });
  await runCron(config, NOW);
  expect(usedTokens(calls)).toEqual([`refresh-${ANNA}`, `refresh-${BINH}`]);
  const anna = await snapshotOf(ANNA, config);
  expect(anna.sleep[0]?.minutesAsleep).toBe(391);
  expect(anna.healthConnection).toEqual({ status: "ok", lastSyncAt: NOW });
  expect((await snapshotOf(BINH, config)).sleep).toEqual([]);
});

test("one person's ended sign-in does not stop the other, and stored data stays", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  await connect(config, BINH);
  stubNetwork(google);
  await runCron(config, NOW);

  stubNetwork({ ...google, [GOOGLE_TOKEN]: grantAllBut(ANNA, "invalid_grant") });
  await runCron(config, NOW + HOUR_MS);
  expect(await healthOf(ANNA, config)).toEqual({ status: "sign-in-expired", lastSyncAt: NOW });
  expect(await healthOf(BINH, config)).toEqual({ status: "ok", lastSyncAt: NOW + HOUR_MS });
  expect((await snapshotOf(ANNA, config)).sleep).toHaveLength(1);

  const calls = stubNetwork(google);
  await runCron(config, NOW + 2 * HOUR_MS);
  expect(usedTokens(calls)).toEqual([`refresh-${BINH}`]);
});

test("an outage is failing, not an ended sign-in", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  stubNetwork({ ...google, [GOOGLE_TOKEN]: unreachable });
  await runCron(config, NOW);
  expect(await healthOf(ANNA, config)).toEqual({ status: "failing", lastSyncAt: null });
});

test("a partly refused read keeps what arrived and is marked as failing", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  stubNetwork({
    ...google,
    [`${GOOGLE_HEALTH}daily-heart-rate-variability`]: () => Response.json({}, { status: 403 }),
  });
  await runCron(config, NOW);
  const { sleep, healthConnection } = await snapshotOf(ANNA, config);
  expect(sleep).toHaveLength(1);
  expect(healthConnection).toEqual({ status: "failing", lastSyncAt: NOW });
});

test("a refused sleep read does not count as the last time numbers arrived", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  stubNetwork({ ...google, [SLEEP]: () => Response.json({}, { status: 403 }) });
  await runCron(config, NOW);
  expect(await healthOf(ANNA, config)).toEqual({ status: "failing", lastSyncAt: null });
});

test("stops copying for someone who is no longer invited", async () => {
  const { config } = createApp({ ALLOWED_EMAILS: BINH });
  await connect(config, ANNA);
  const calls = stubNetwork();
  await runCron(config, NOW);
  expect(calls).toEqual([]);
});

test("a sync that ends late does not bring back a removed connection", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  stubNetwork({
    [GOOGLE_TOKEN]: async () => {
      await callAs(ANNA, config, "DELETE /api/connect/health");
      return refused("invalid_grant");
    },
  });
  await runCron(config, NOW);
  expect(await healthOf(ANNA, config)).toEqual({ status: "never-connected" });
});

test("a sync that outlives its connection stores no days", async () => {
  const { config, sqlite } = createApp();
  await connect(config, ANNA);
  const calls = stubNetwork({
    ...google,
    [GOOGLE_TOKEN]: async (call) => {
      await callAs(ANNA, config, "DELETE /api/connect/health");
      return grant(call);
    },
  });
  await runCron(config, NOW);
  expect(calls.some(({ url }) => url.href.startsWith(SLEEP))).toBe(true);
  expect(daysOf(sqlite)).toEqual([]);
});

test("a sync with a replaced sign-in neither adds nor clears days", async () => {
  const { config, sqlite } = createApp();
  await connect(config, ANNA);
  stubNetwork(google);
  await runCron(config, NOW);
  const before = daysOf(sqlite);
  const other = { dataPoints: [sleepPoint("2026-12-23T00:30", "2026-12-23T07:30")] };
  stubNetwork({
    ...google,
    [SLEEP]: async () => {
      await saveHealthConnection(config, ANNA, {
        refreshToken: "newer",
        healthUserId: `google-${ANNA}`,
      });
      return other;
    },
  });
  await runCron(config, NOW + HOUR_MS);
  expect(daysOf(sqlite)).toEqual(before);
  expect((await snapshotOf(ANNA, config)).sleep).toHaveLength(1);
});

test("a sync with an old token does not spoil a newer sign-in", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  stubNetwork({
    [GOOGLE_TOKEN]: async () => {
      await saveHealthConnection(config, ANNA, {
        refreshToken: "newer",
        healthUserId: `google-${ANNA}`,
      });
      return refused("invalid_grant");
    },
  });
  await runCron(config, NOW);
  expect(await healthOf(ANNA, config)).toEqual({ status: "failing", lastSyncAt: null });
});

const night = (wake: string) => sleepPoint(`${wake}T00:30`, `${wake}T07:30`);
const nightsStored = async (config: Config, userId = ANNA) =>
  (await snapshotOf(userId, config)).nightDetails.map(({ date }) => date);

test("a night deleted in Google goes away, with its heart rate and nothing else", async () => {
  const { config, sqlite } = createApp();
  await connect(config, ANNA);
  await connect(config, BINH);
  const steps = {
    rollupDataPoints: [
      { civilStartTime: { date: { year: 2026, month: 12, day: 26 } }, steps: { countSum: "7421" } },
    ],
  };
  const heartRate = {
    rollupDataPoints: [
      {
        startTime: "2026-12-25T18:00:00Z",
        heartRate: { beatsPerMinuteMin: 50, beatsPerMinuteAvg: 55, beatsPerMinuteMax: 60 },
      },
    ],
  };
  const both = { dataPoints: [night("2026-12-25"), night("2026-12-26")] };
  const full = {
    ...google,
    [SLEEP]: () => both,
    [`${GOOGLE_HEALTH}steps`]: () => steps,
    [`${GOOGLE_HEALTH}heart-rate/`]: () => heartRate,
  };
  const lastNight = () =>
    JSON.parse(
      String(
        sqlite
          .prepare("SELECT data FROM days WHERE user_id = ? AND date = '2026-12-26'")
          .get(ANNA)?.["data"],
      ),
    );
  stubNetwork(full);
  await runCron(config, NOW);
  expect(lastNight().summary.sleepingHeartRate).toBeDefined();
  const one = { dataPoints: [night("2026-12-25")] };
  stubNetwork({ ...full, [SLEEP]: (call) => (isAnna(call) ? one : both) });
  await runCron(config, NOW + HOUR_MS);
  expect(await nightsStored(config)).toEqual(["2026-12-25"]);
  expect(lastNight()).toEqual({ summary: { steps: 7421 }, detail: {} });
  expect(await nightsStored(config, BINH)).toEqual(["2026-12-25", "2026-12-26"]);
});

test("an answer without any sleep deletes nothing", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  const both = ["2026-12-25", "2026-12-26"];
  stubNetwork({ ...google, [SLEEP]: () => ({ dataPoints: both.map(night) }) });
  await runCron(config, NOW);
  stubNetwork({ ...google, [SLEEP]: () => ({}) });
  await runCron(config, NOW + HOUR_MS);
  expect(await nightsStored(config)).toEqual(both);
});

test("nights at or before the first date of the read are never cleared", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  const old = ["2026-12-11", "2026-12-12", "2026-12-13"];
  stubNetwork({ ...google, [SLEEP]: () => ({ dataPoints: old.map(night) }) });
  await runCron(config, NOW);
  const calls = stubNetwork({
    ...google,
    [SLEEP]: () => ({ dataPoints: [night("2026-12-25")] }),
  });
  await runCron(config, NOW + HOUR_MS);
  const read = calls.find(({ url }) => url.href.startsWith(SLEEP));
  expect(read?.url.searchParams.get("filter")).toContain('>= "2026-12-12"');
  expect(await nightsStored(config)).toEqual(["2026-12-11", "2026-12-12", "2026-12-25"]);
});

test("a sleep read cut off after its first page clears nothing", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  const all = ["2026-12-24", "2026-12-25", "2026-12-26"];
  stubNetwork({ ...google, [SLEEP]: () => ({ dataPoints: all.map(night) }) });
  await runCron(config, NOW);
  const paged = (last: () => unknown) => ({
    ...google,
    [SLEEP]: ({ url }: Outgoing) =>
      url.searchParams.get("pageToken") === "next"
        ? last()
        : { dataPoints: [night("2026-12-26")], nextPageToken: "next" },
  });
  stubNetwork(paged(() => Response.json({}, { status: 403 })));
  await runCron(config, NOW + HOUR_MS);
  expect(await nightsStored(config)).toEqual(all);

  stubNetwork(paged(() => ({ dataPoints: [night("2026-12-24")] })));
  await runCron(config, NOW + 2 * HOUR_MS);
  expect(await nightsStored(config)).toEqual(["2026-12-24", "2026-12-26"]);
});

test("logs only the kind of failure", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  await connect(config, BINH);
  stubNetwork({
    ...google,
    [GOOGLE_TOKEN]: grantAllBut(ANNA, "invalid_grant"),
    [`${GOOGLE_HEALTH}steps`]: () => Response.json({ error: { message: BINH } }, { status: 403 }),
  });
  await runCron(config, NOW);
  expect(logs.toSorted()).toEqual(["health-read-failed invalid_grant", "health-read-incomplete 1"]);
});

const tracker = {
  name: "users/me/pairedDevices/invented-device",
  macAddress: "00:00:5E:00:53:01",
  deviceType: "TRACKER",
  lastSyncTime: "2026-12-26T00:40:00Z",
};
const BAND_SYNC = Date.parse(tracker.lastSyncTime);
const withDevices = (reply: () => unknown) => ({ ...google, [GOOGLE_DEVICES]: reply });
const bandSyncOf = async (config: Config, userId = ANNA) =>
  (await snapshotOf(userId, config)).bandSyncAt;

test("keeps the newest sync time of the band and nothing else about it", async () => {
  const { config, sqlite } = createApp();
  await connect(config, ANNA);
  await connect(config, BINH);
  const pairedDevices = [
    { ...tracker, lastSyncTime: "2026-12-25T10:00:00Z" },
    tracker,
    { ...tracker, deviceType: "SMARTWATCH", lastSyncTime: "2026-12-26T00:59:00Z" },
  ];
  stubNetwork({ ...google, [GOOGLE_DEVICES]: (call) => (isAnna(call) ? { pairedDevices } : {}) });
  await runCron(config, NOW);
  expect(await bandSyncOf(config)).toBe(BAND_SYNC);
  expect(await bandSyncOf(config, BINH)).toBeNull();
  const stored = JSON.stringify([
    sqlite.prepare("SELECT * FROM health_connections").all(),
    sqlite.prepare("SELECT * FROM days").all(),
    await snapshotOf(ANNA, config),
    logs,
  ]);
  expect(stored).not.toContain(tracker.macAddress);
  expect(stored).not.toContain("invented-device");
});

test.each([
  ["the permission is refused", () => Response.json({}, { status: 403 })],
  ["the call fails", unreachable],
  ["there is no band", () => ({ pairedDevices: [{ ...tracker, deviceType: "SMARTWATCH" }] })],
  ["the band has never synced", () => ({ pairedDevices: [{ deviceType: "TRACKER" }] })],
])("forgets the band's sync time when %s, and still copies the days", async (_, reply) => {
  const { config } = createApp();
  await connect(config, ANNA);
  stubNetwork(withDevices(() => ({ pairedDevices: [tracker] })));
  await runCron(config, NOW);
  expect(await bandSyncOf(config)).toBe(BAND_SYNC);
  stubNetwork(withDevices(reply));
  await runCron(config, NOW + HOUR_MS);
  expect(await bandSyncOf(config)).toBeNull();
  expect(await healthOf(ANNA, config)).toEqual({ status: "ok", lastSyncAt: NOW + HOUR_MS });
});

const utc = (time: string) => Date.parse(`2026-12-${time}:00Z`);
const RECENT_HEART_RATE = `${GOOGLE_HEALTH}heart-rate/dataPoints:rollUp`;
const heartRateAt = (time: string) => ({
  startTime: `2026-12-${time}:00Z`,
  heartRate: { beatsPerMinuteMin: 50, beatsPerMinuteAvg: 55, beatsPerMinuteMax: 60 },
});

test("keeps when the band measured, without the heart rates", async () => {
  const { config, sqlite } = createApp();
  await connect(config, ANNA);
  const readings = ["26T00:10", "25T16:00", "25T16:05", "25T16:15", "25T16:30"].map(heartRateAt);
  const calls = stubNetwork({
    ...google,
    [SLEEP]: () => ({}),
    [RECENT_HEART_RATE]: () => ({ rollupDataPoints: readings }),
  });
  await runCron(config, NOW + 60_000);
  const { bandWear } = await snapshotOf(ANNA, config);
  expect(bandWear).toEqual({
    checkedFrom: NOW - 36 * HOUR_MS,
    worn: [
      [utc("25T16:00"), utc("25T16:20")],
      [utc("25T16:30"), utc("25T16:35")],
      [utc("26T00:10"), utc("26T00:15")],
    ],
  });
  const asked = calls.find(({ url }) => url.href.startsWith(RECENT_HEART_RATE));
  expect(JSON.parse(String(asked?.init?.body))).toMatchObject({
    windowSize: "300s",
    dataSourceFamily: "users/me/dataSourceFamilies/google-wearables",
  });
  const stored = JSON.stringify(sqlite.prepare("SELECT band_wear FROM health_connections").all());
  expect(stored).not.toMatch(/heartRate|beats/);
});

test("asks when the band measured only after its sync time is known", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  const order: string[] = [];
  stubNetwork({
    ...google,
    [GOOGLE_DEVICES]: async () => {
      await new Promise((done) => setTimeout(done, 5));
      order.push("sync time");
      return { pairedDevices: [tracker] };
    },
    [`${GOOGLE_HEALTH}heart-rate/`]: ({ init }) => {
      if (String(init?.body).includes("google-wearables")) order.push("worn");
      return {};
    },
  });
  await runCron(config, NOW);
  expect(order).toEqual(["sync time", "worn"]);
});

test("forgets when the band measured once Google refuses, and still copies the days", async () => {
  const { config } = createApp();
  await connect(config, ANNA);
  stubNetwork({ ...google, [SLEEP]: () => ({}) });
  await runCron(config, NOW);
  expect((await snapshotOf(ANNA, config)).bandWear?.worn).toEqual([]);
  stubNetwork({
    ...google,
    [SLEEP]: () => ({}),
    [RECENT_HEART_RATE]: () => Response.json({}, { status: 403 }),
  });
  await runCron(config, NOW + HOUR_MS);
  const { bandWear, healthConnection } = await snapshotOf(ANNA, config);
  expect(bandWear).toBeNull();
  expect(healthConnection.status).toBe("ok");
});
