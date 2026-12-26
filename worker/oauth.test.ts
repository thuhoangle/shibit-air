// @vitest-environment node
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_SETTINGS } from "#shared/settings.ts";
import type { Config } from "#worker/config.ts";
import { storeDay } from "#worker/health-fixtures.ts";
import {
  ANNA,
  BINH,
  GOOGLE_DEVICES,
  GOOGLE_FREE_BUSY,
  GOOGLE_HEALTH,
  GOOGLE_IDENTITY,
  GOOGLE_TOKEN,
  ORIGIN,
  callAs,
  captureLogs,
  createApp,
  formOf,
  refused,
  runCron,
  snapshotOf,
  stubNetwork,
} from "#worker/test-helpers.ts";

const HEALTH_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
];
const BAND_SCOPE = "https://www.googleapis.com/auth/googlehealth.settings.readonly";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
const NAMES_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned.readonly";
const REFRESH_TOKEN = "invented-refresh-token";
const granted = {
  access_token: "access",
  refresh_token: REFRESH_TOKEN,
  scope: [...HEALTH_SCOPES, BAND_SCOPE, CALENDAR_SCOPE, NAMES_SCOPE].join(" "),
};
const google = (token: unknown, healthUserId: unknown = "invented-user-1") => ({
  [GOOGLE_IDENTITY]: () => ({ healthUserId }),
  [GOOGLE_HEALTH]: () => ({}),
  [GOOGLE_DEVICES]: () => ({}),
  [GOOGLE_FREE_BUSY]: () => ({ calendars: { primary: { busy: [] } } }),
  [GOOGLE_TOKEN]: () => token,
});

let logs: string[] = [];

beforeEach(() => {
  stubNetwork(google(granted));
  logs = captureLogs();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function start(config: Config, what = "health", email = ANNA): Promise<URLSearchParams> {
  const response = await callAs(email, config, `GET /api/connect/${what}`);
  expect(response.status).toBe(302);
  const url = new URL(response.headers.get("Location") ?? "");
  expect(url.origin).toBe("https://accounts.google.com");
  return url.searchParams;
}

async function finish(config: Config, query: Record<string, string>, email = ANNA) {
  const target = `GET /api/connect/callback?${new URLSearchParams(query)}` as const;
  const response = await callAs(email, config, target);
  expect(response.status).toBe(302);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return response.headers.get("Location");
}

const stateOf = (query: URLSearchParams): string => query.get("state") ?? "";
const connect = async (config: Config, what?: string, email?: string) =>
  finish(config, { state: stateOf(await start(config, what, email)), code: "x" }, email);
const healthOf = async (config: Config, email = ANNA) =>
  (await snapshotOf(email, config)).healthConnection.status;

test("signs in with PKCE, stores the token sealed and reads the first days", async () => {
  const { config, sqlite } = createApp();
  const query = await start(config);
  expect(Object.fromEntries(query)).toMatchObject({
    client_id: "client-id",
    redirect_uri: `${ORIGIN}/api/connect/callback`,
    response_type: "code",
    access_type: "offline",
    scope: [...HEALTH_SCOPES, BAND_SCOPE].join(" "),
    code_challenge_method: "S256",
  });
  expect(query.get("prompt")?.split(" ")).toContain("consent");
  const calls = stubNetwork(google(granted));
  expect(await finish(config, { state: stateOf(query), code: "code-1" })).toBe("/cai-dat");

  const form = calls[0] ? formOf(calls[0]) : new URLSearchParams();
  expect(form.get("code")).toBe("code-1");
  const verifier = form.get("code_verifier") ?? "";
  expect(createHash("sha256").update(verifier).digest("base64url")).toBe(
    query.get("code_challenge"),
  );
  expect(await healthOf(config)).toBe("ok");
  const stored = JSON.stringify(sqlite.prepare("SELECT * FROM health_connections").all());
  expect(stored).not.toContain(REFRESH_TOKEN);
  expect(stored).not.toContain(Buffer.from(REFRESH_TOKEN).toString("base64").slice(0, 20));
});

test("refuses a wrong, reused, late or somebody else's state", async () => {
  vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
  const { config } = createApp();
  const calls = stubNetwork(google(granted));
  const state = stateOf(await start(config));
  const refusal = "/cai-dat?loi=state";
  expect(await finish(config, { code: "x" })).toBe(refusal);
  expect(await finish(config, { state: "made-up", code: "x" })).toBe(refusal);
  expect(await finish(config, { state, code: "x" }, BINH)).toBe(refusal);
  expect(calls).toEqual([]);
  expect(await healthOf(config, BINH)).toBe("never-connected");

  expect(await finish(config, { state, code: "x" })).toBe("/cai-dat");
  expect(await finish(config, { state, code: "x" })).toBe(refusal);

  const late = stateOf(await start(config));
  vi.setSystemTime(Date.now() + 11 * 60_000);
  expect(await finish(config, { state: late, code: "x" })).toBe(refusal);
});

test.each([
  ["google", refused("invalid_grant")],
  ["blocked", refused("admin_policy_enforced")],
  ["missing-scopes", { ...granted, scope: HEALTH_SCOPES[0] }],
  ["no-refresh-token", { ...granted, refresh_token: undefined }],
])("reports %s and stores nothing", async (code, token) => {
  const { config, sqlite } = createApp();
  const health = stateOf(await start(config));
  stubNetwork(google(token));
  const sent = { state: health, code: "one-time-code" };
  expect(await finish(config, sent)).toBe(`/cai-dat?loi=${code}`);
  for (const secret of [...Object.values(sent), REFRESH_TOKEN, ANNA]) {
    expect(logs.join("\n")).not.toContain(secret);
  }
  expect(sqlite.prepare("SELECT * FROM health_connections").all()).toEqual([]);
});

test("reports a refusal without saying whose it was", async () => {
  const { config } = createApp();
  const state = stateOf(await start(config));
  expect(await finish(config, { state, error: "access_denied" })).toBe("/cai-dat?loi=not-granted");
});

test.each([
  { GOOGLE_CLIENT_ID: "" },
  { GOOGLE_CLIENT_SECRET: "" },
  { TOKEN_KEY: "c2hvcnQ=" },
  { DATA_SOURCE: "sample" },
])("does not start a sign-in with %o", async (overrides) => {
  const { config, sqlite } = createApp(overrides);
  const response = await callAs(ANNA, config, "GET /api/connect/health");
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe("/cai-dat?loi=not-configured");
  expect(sqlite.prepare("SELECT * FROM sign_ins").all()).toEqual([]);
});

test("disconnecting health forgets one person's token and leaves the other's", async () => {
  const { config, sqlite } = createApp();
  await connect(config);
  await connect(config, "health", BINH);
  expect((await callAs(ANNA, config, "DELETE /api/connect/health")).status).toBe(204);
  expect(await healthOf(config)).toBe("never-connected");
  expect(await healthOf(config, BINH)).toBe("ok");
  expect(sqlite.prepare("SELECT user_id FROM health_connections").all()).toHaveLength(1);
});

const TODAY = new Date().toISOString().slice(0, 10);
const stepsOf = async (config: Config, email = ANNA) =>
  (await snapshotOf(email, config)).steps.map(({ value }) => value);

test("disconnecting health deletes that person's days and nothing they entered", async () => {
  const { config, sqlite } = createApp();
  await connect(config);
  await connect(config, "health", BINH);
  for (const email of [ANNA, BINH]) storeDay(sqlite, email, TODAY, { summary: { steps: 7421 } });
  await callAs(ANNA, config, `PUT /api/cycle/periods/${TODAY}`);
  await callAs(ANNA, config, "PUT /api/settings", {
    body: { ...DEFAULT_SETTINGS, targetMinutes: 480 },
  });
  await callAs(ANNA, config, "DELETE /api/connect/health");
  expect(await snapshotOf(ANNA, config)).toMatchObject({
    steps: [],
    periodStarts: [TODAY],
    settings: { targetMinutes: 480 },
  });
  expect(sqlite.prepare("SELECT user_id FROM days").all()).toEqual([{ user_id: BINH }]);
  expect(await connect(config)).toBe("/cai-dat");
  expect(await stepsOf(config)).toEqual([]);
});

test("signing in again after an ended sign-in keeps the stored days", async () => {
  const { config, sqlite } = createApp();
  await connect(config);
  storeDay(sqlite, ANNA, TODAY, { summary: { steps: 7421 } });
  stubNetwork(google(refused("invalid_grant")));
  await runCron(config);
  expect(await healthOf(config)).toBe("sign-in-expired");
  stubNetwork(google(granted));
  expect(await connect(config)).toBe("/cai-dat");
  expect(await healthOf(config)).toBe("ok");
  expect(await stepsOf(config)).toEqual([7421]);
});

test("signing in with a different Google account starts from nothing", async () => {
  const { config, sqlite } = createApp();
  await connect(config);
  await connect(config, "health", BINH);
  storeDay(sqlite, ANNA, TODAY, { summary: { steps: 7421 } });
  storeDay(sqlite, BINH, TODAY, { summary: { steps: 5000 } });
  stubNetwork(google(granted, "invented-user-2"));
  expect(await connect(config)).toBe("/cai-dat");
  expect(await stepsOf(config)).toEqual([]);
  expect(sqlite.prepare("SELECT user_id FROM days").all()).toEqual([{ user_id: BINH }]);
  const stored = JSON.stringify(sqlite.prepare("SELECT * FROM health_connections").all());
  expect(stored).not.toContain("invented-user");
});

test("a sign-in that does not say whose data it is changes nothing", async () => {
  const { config, sqlite } = createApp();
  await connect(config);
  storeDay(sqlite, ANNA, TODAY, { summary: { steps: 7421 } });
  const before = sqlite.prepare("SELECT * FROM health_connections").all();
  stubNetwork(google(granted, null));
  expect(await connect(config)).toBe("/cai-dat?loi=google");
  expect(sqlite.prepare("SELECT * FROM health_connections").all()).toEqual(before);
  expect(await stepsOf(config)).toEqual([7421]);
});

test("the sample leaves the real health connection and days alone", async () => {
  const { config, sqlite } = createApp();
  await connect(config);
  storeDay(sqlite, ANNA, TODAY, { summary: { steps: 7421 } });
  const state = stateOf(await start(config));
  const real = () => [
    sqlite.prepare("SELECT * FROM health_connections").all(),
    sqlite.prepare("SELECT * FROM days").all(),
  ];
  const before = real();
  const sample = { ...config, DATA_SOURCE: "sample" };
  const calls = stubNetwork(google(granted));
  expect((await callAs(ANNA, sample, "DELETE /api/connect/health")).status).toBe(204);
  expect.soft(real()).toEqual(before);
  expect.soft(await finish(sample, { state, code: "x" })).toBe("/cai-dat?loi=not-configured");
  await runCron(sample);
  expect.soft(calls).toEqual([]);
  expect(real()).toEqual(before);
});

test("connects without the permission for the band's sync time", async () => {
  const { config } = createApp();
  const state = stateOf(await start(config));
  stubNetwork({
    ...google({ ...granted, scope: HEALTH_SCOPES.join(" ") }),
    [GOOGLE_DEVICES]: () => Response.json({}, { status: 403 }),
  });
  expect(await finish(config, { state, code: "x" })).toBe("/cai-dat");
  expect(await healthOf(config)).toBe("ok");
  expect((await snapshotOf(ANNA, config)).bandSyncAt).toBeNull();
});

test("each calendar sign-in adds a source with a random id and asks for busy times and names", async () => {
  const { config, sqlite } = createApp();
  expect((await start(config, "calendar?label=work")).get("scope")).toBe(
    `${CALENDAR_SCOPE} ${NAMES_SCOPE}`,
  );
  expect(await connect(config, "calendar?label=work")).toBe("/cai-dat");
  expect(await connect(config, "calendar?label=work")).toBe("/cai-dat");
  expect(await connect(config, "calendar?label=personal")).toBe("/cai-dat");
  const { calendars } = await snapshotOf(ANNA, config);
  expect(calendars.map(({ label }) => label)).toEqual(["personal", "work", "work"]);
  expect(new Set(calendars.map(({ id }) => id)).size).toBe(3);
  for (const { id } of calendars) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/);
  const stored = JSON.stringify(sqlite.prepare("SELECT * FROM calendars").all());
  expect(stored).not.toContain(REFRESH_TOKEN);
});

test("a calendar connects without names, but not without busy times", async () => {
  const { config, sqlite } = createApp();
  const finishWith = async (scope: string) => {
    stubNetwork(google({ ...granted, scope }));
    return connect(config, "calendar?label=work");
  };
  for (const scope of [NAMES_SCOPE, `${CALENDAR_SCOPE}.other ${NAMES_SCOPE}`]) {
    // oxlint-disable-next-line no-await-in-loop -- one sign-in at a time per person
    expect(await finishWith(scope)).toBe("/cai-dat?loi=missing-scopes");
  }
  expect(sqlite.prepare("SELECT id FROM calendars").all()).toEqual([]);
  expect(await finishWith(CALENDAR_SCOPE)).toBe("/cai-dat");
  expect((await snapshotOf(ANNA, config)).calendars[0]?.connection.status).toBe("ok");
});

test("signing in again to a calendar keeps its id, and only its owner can", async () => {
  const { config } = createApp();
  await connect(config, "calendar?label=work");
  const [before] = (await snapshotOf(ANNA, config)).calendars;
  const target = `calendar?id=${before?.id}`;
  expect((await callAs(BINH, config, `GET /api/connect/${target}`)).status).toBe(404);
  expect(await connect(config, target)).toBe("/cai-dat");
  expect((await snapshotOf(ANNA, config)).calendars.map(({ id }) => id)).toEqual([before?.id]);

  const state = stateOf(await start(config, target));
  await callAs(ANNA, config, `DELETE /api/calendars/${before?.id}`);
  expect(await finish(config, { state, code: "x" })).toBe("/cai-dat?loi=removed");
  expect((await snapshotOf(ANNA, config)).calendars).toEqual([]);
});

test("a calendar needs a known label", async () => {
  const { config } = createApp();
  expect((await callAs(ANNA, config, "GET /api/connect/calendar")).status).toBe(400);
  expect((await callAs(ANNA, config, "GET /api/connect/calendar?label=club")).status).toBe(400);
});

test("connecting a calendar of another Google account keeps the person signed in", async () => {
  const { config, sqlite } = createApp();
  await connect(config, "calendar?label=work");
  const people = sqlite.prepare("SELECT DISTINCT user_id FROM sessions").all();
  expect(people).toEqual([{ user_id: ANNA }]);
  expect(sqlite.prepare("SELECT user_id FROM calendars").all()).toEqual([{ user_id: ANNA }]);
});
