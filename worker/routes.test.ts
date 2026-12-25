// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSample } from "#shared/sample.ts";
import { DEFAULT_SETTINGS } from "#shared/settings.ts";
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

const settings = { ...DEFAULT_SETTINGS, targetMinutes: 480, cycleInMessage: false };

test("keeps what a person enters and shows it in their snapshot", async () => {
  const { config } = createApp();
  const responses = await Promise.all([
    callAs(ANNA, config, "PUT /api/settings", { body: settings }),
    callAs(ANNA, config, "PUT /api/cycle/periods/2026-12-20"),
    callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-21", { body: ["Mệt", "Đau đầu"] }),
    callAs(ANNA, config, "PUT /api/alerts/2026-12-25/bedtime"),
  ]);
  expect(responses.map(({ status }) => status)).toEqual([204, 204, 204, 204]);
  expect(await snapshotOf(ANNA, config)).toMatchObject({
    settings,
    periodStarts: ["2026-12-20"],
    feelings: [{ date: "2026-12-21", names: ["Mệt", "Đau đầu"] }],
    dismissedAlerts: [{ date: "2026-12-25", rule: "bedtime" }],
  });
});

test("settings saved with the old alert switches keep everything else", async () => {
  const { config, sqlite } = createApp();
  const migration = new URL("../migrations/0006_remove_alert_switches.sql", import.meta.url);
  const own = {
    ...settings,
    preparationMinutes: 45,
    blockOrder: ["cycle", "work", "diff", "vitals", "move"],
    hiddenBlocks: ["move"],
  };
  const save = sqlite.prepare("INSERT INTO settings (user_id, data) VALUES (?, ?)");
  save.run(ANNA, JSON.stringify({ ...own, alerts: { bedtime: true, "low-hrv": false } }));
  save.run(BINH, JSON.stringify(settings));
  expect((await snapshotOf(ANNA, config)).settings).toEqual(DEFAULT_SETTINGS);
  sqlite.exec(readFileSync(migration, "utf8"));
  expect((await snapshotOf(ANNA, config)).settings).toEqual(own);
  expect((await snapshotOf(BINH, config)).settings).toEqual(settings);
});

test("undoes entries, and doing either twice is harmless", async () => {
  const { config, sqlite } = createApp();
  const run = async (target: `${string} /api/${string}`, body?: unknown) => {
    expect((await callAs(ANNA, config, target, { body })).status).toBe(204);
  };
  await run("PUT /api/cycle/periods/2026-12-20");
  await run("PUT /api/cycle/periods/2026-12-20");
  await run("PUT /api/cycle/feelings/2026-12-20", ["Mệt"]);
  await run("PUT /api/alerts/2026-12-25/bedtime");
  await run("PUT /api/alerts/2026-12-25/low-hrv");
  await run("PUT /api/alerts/2026-12-24/low-hrv");
  await run("DELETE /api/cycle/periods/2026-12-20");
  await run("DELETE /api/cycle/periods/2026-12-20");
  await run("PUT /api/cycle/feelings/2026-12-20", []);
  await run("DELETE /api/alerts/2026-12-25");
  expect(await snapshotOf(ANNA, config)).toMatchObject({
    periodStarts: [],
    feelings: [],
    dismissedAlerts: [{ date: "2026-12-24", rule: "low-hrv" }],
  });
  expect(sqlite.prepare("SELECT * FROM feelings").all()).toEqual([]);
});

test("one person cannot read or change what another entered", async () => {
  const { config } = createApp();
  await callAs(BINH, config, "PUT /api/settings", { body: settings });
  await callAs(BINH, config, "PUT /api/cycle/periods/2026-12-20");
  await callAs(BINH, config, "PUT /api/cycle/feelings/2026-12-20", { body: ["Mệt"] });
  await callAs(BINH, config, "PUT /api/alerts/2026-12-20/bedtime");
  const before = await snapshotOf(BINH, config);
  expect(before.periodStarts).toEqual(["2026-12-20"]);

  expect(await snapshotOf(ANNA, config)).toMatchObject({
    settings: DEFAULT_SETTINGS,
    periodStarts: [],
    feelings: [],
    dismissedAlerts: [],
  });
  await callAs(ANNA, config, "PUT /api/settings", { body: DEFAULT_SETTINGS });
  await callAs(ANNA, config, "DELETE /api/cycle/periods/2026-12-20");
  await callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-20", { body: [] });
  await callAs(ANNA, config, "DELETE /api/alerts/2026-12-20");
  expect(await snapshotOf(BINH, config)).toEqual(before);
});

test.each([["https://evil.example.test"], [null], ["null"]])(
  "refuses a write whose Origin is %s",
  async (origin) => {
    const { config } = createApp();
    const response = await callAs(ANNA, config, "PUT /api/cycle/periods/2026-12-20", { origin });
    expect(response.status).toBe(403);
    expect((await snapshotOf(ANNA, config)).periodStarts).toEqual([]);
  },
);

test("invalid input is refused and changes nothing", async () => {
  const { config } = createApp();
  await callAs(ANNA, config, "PUT /api/settings", { body: settings });
  await callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-20", { body: ["Mệt"] });
  const before = await snapshotOf(ANNA, config);
  const attempts = [
    callAs(ANNA, config, "PUT /api/settings", { body: { ...settings, targetMinutes: 5 } }),
    callAs(ANNA, config, "PUT /api/settings", { body: "{not json" }),
    callAs(ANNA, config, "PUT /api/settings"),
    callAs(ANNA, config, "PUT /api/cycle/periods/2026-02-30"),
    callAs(ANNA, config, "DELETE /api/cycle/periods/yesterday"),
    callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-20", { body: ["Vui"] }),
    callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-20", { body: { names: [] } }),
    callAs(ANNA, config, "PUT /api/alerts/2026-12-20/unknown-rule"),
  ];
  for (const { status } of await Promise.all(attempts)) expect(status).toBe(400);
  expect(await snapshotOf(ANNA, config)).toEqual(before);
});

test("accepts a cycle date one day ahead of UTC and no further", async () => {
  const { config } = createApp();
  const put = async (date: string) =>
    (await callAs(ANNA, config, `PUT /api/cycle/periods/${date}`)).status;
  expect(await put("2026-12-27")).toBe(204);
  expect(await put("2026-12-28")).toBe(400);
  const feelings = await callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-28", {
    body: ["Mệt"],
  });
  expect(feelings.status).toBe(400);
});

test("tells unknown paths from wrong methods", async () => {
  const { config } = createApp();
  const statusOf = async (target: `${string} /api/${string}`) =>
    (await callAs(ANNA, config, target)).status;
  expect(await statusOf("GET /api/unknown")).toBe(404);
  expect(await statusOf("GET /api/snapshot/extra")).toBe(404);
  expect(await statusOf("GET /api/connect/fitbit")).toBe(404);
  expect(await statusOf("POST /api/snapshot")).toBe(405);
  expect(await statusOf("GET /api/settings")).toBe(405);
});

test("the sample shows added entries, and keeps them apart from real ones", async () => {
  const { config } = createApp({ DATA_SOURCE: "sample" });
  const sample = createSample();
  expect(await snapshotOf(ANNA, config)).toEqual(sample);

  await callAs(ANNA, config, "PUT /api/settings", { body: settings });
  await callAs(ANNA, config, "PUT /api/cycle/periods/2026-11-20");
  await callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-24", { body: ["Đau lưng"] });
  await callAs(ANNA, config, "PUT /api/alerts/2026-12-25/bedtime");
  const changed = await snapshotOf(ANNA, config);
  expect(changed.settings).toEqual(settings);
  expect(changed.periodStarts).toEqual([...sample.periodStarts, "2026-11-20"].toSorted());
  expect(changed.feelings).toEqual([
    { date: "2026-12-24", names: ["Đau lưng"] },
    ...sample.feelings,
  ]);
  expect(changed.dismissedAlerts).toEqual([{ date: "2026-12-25", rule: "bedtime" }]);

  expect(await snapshotOf(ANNA, { ...config, DATA_SOURCE: "real" })).toMatchObject({
    source: "real",
    sleep: [],
    periodStarts: [],
    feelings: [],
    settings: DEFAULT_SETTINGS,
  });
});

test("in the sample, only added period starts can be removed, and any feelings can", async () => {
  const { config } = createApp({ DATA_SOURCE: "sample" });
  const sample = createSample();
  await callAs(ANNA, config, "PUT /api/cycle/periods/2026-11-20");
  await callAs(ANNA, config, "DELETE /api/cycle/periods/2026-11-20");
  await callAs(ANNA, config, "DELETE /api/cycle/periods/2026-12-07");
  await callAs(ANNA, config, "PUT /api/cycle/feelings/2026-12-25", { body: [] });
  const changed = await snapshotOf(ANNA, config);
  expect(changed.periodStarts).toEqual(sample.periodStarts);
  expect(changed.feelings).toEqual([]);
});

test("a mistyped data source is an error, never the sample", async () => {
  vi.spyOn(console, "error").mockReturnValue();
  const { config } = createApp({ DATA_SOURCE: "Real" });
  const response = await callAs(ANNA, config, "GET /api/snapshot");
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "internal" });
});

const padded = (bytes: number) => JSON.stringify(settings).padEnd(bytes);

test("refuses a body over 16 KB and keeps what was there", async () => {
  const { config } = createApp();
  const put = (body: string) => callAs(ANNA, config, "PUT /api/settings", { body });
  expect((await put(padded(16 * 1024 + 1))).status).toBe(413);
  expect(await snapshotOf(ANNA, config)).toMatchObject({ settings: DEFAULT_SETTINGS });
  expect((await put(padded(16 * 1024))).status).toBe(204);
});
