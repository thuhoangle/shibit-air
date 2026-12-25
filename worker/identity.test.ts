// @vitest-environment node
import { generateKeyPair } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  ANNA,
  ORIGIN,
  callAs,
  createApp,
  send,
  signAccessToken,
  stubNetwork,
} from "#worker/test-helpers.ts";

beforeEach(() => {
  stubNetwork();
  vi.spyOn(console, "warn").mockReturnValue();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const past = () => Math.floor(Date.now() / 1000) - 60;

async function statusWith(token: string, overrides = {}): Promise<number> {
  const headers = new Headers({ "Cf-Access-Jwt-Assertion": token });
  const { config } = createApp(overrides);
  return (await send(config, new Request(`${ORIGIN}/api/snapshot`, { headers }))).status;
}

test("lets an invited person in, whatever the letter case of the address", async () => {
  expect(await statusWith(await signAccessToken({ email: ANNA.toUpperCase() }))).toBe(200);
});

test("refuses a request without a token, on unknown paths too", async () => {
  const { config } = createApp();
  const response = await send(config, new Request(`${ORIGIN}/api/nothing-here`));
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "sign-in-required" });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

test("refuses a token signed with another key", async () => {
  const { privateKey } = await generateKeyPair("RS256");
  expect(await statusWith(await signAccessToken({ email: ANNA }, { key: privateKey }))).toBe(401);
});

test.each([
  ["an expired token", { expiresAt: past() }],
  ["a token for another application", { audience: "other-app" }],
  ["a token from another team", { issuer: "https://other.cloudflareaccess.com" }],
])("refuses %s", async (_, options) => {
  expect(await statusWith(await signAccessToken({ email: ANNA }, options))).toBe(401);
});

test("refuses a service token, which has no email", async () => {
  expect(await statusWith(await signAccessToken({ common_name: ANNA }))).toBe(401);
});

test.each([{ ACCESS_AUD: "" }, { ACCESS_TEAM_DOMAIN: "" }])(
  "refuses everyone while %o is not set",
  async (overrides) => {
    expect(await statusWith(await signAccessToken({ email: ANNA }), overrides)).toBe(401);
  },
);

test.each([
  "GET /api/snapshot",
  "PUT /api/settings",
  "PUT /api/cycle/periods/2026-12-20",
  "DELETE /api/cycle/periods/2026-12-20",
  "PUT /api/cycle/feelings/2026-12-20",
  "PUT /api/alerts/2026-12-20/bedtime",
  "DELETE /api/alerts/2026-12-20",
  "GET /api/connect/health",
  "GET /api/connect/calendar?label=work",
  "GET /api/connect/callback?state=x&code=y",
  "DELETE /api/connect/health",
  "PUT /api/calendars/some-id",
  "DELETE /api/calendars/some-id",
] as const)("refuses an uninvited person on %s", async (target) => {
  const { config, sqlite } = createApp();
  const database = vi.spyOn(sqlite, "prepare");
  const response = await callAs("eve@example.test", config, target);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "not-invited" });
  expect(database).not.toHaveBeenCalled();
});

test("invites nobody when the list is empty", async () => {
  const token = await signAccessToken({ email: ANNA });
  expect(await statusWith(token, { ALLOWED_EMAILS: "" })).toBe(403);
});

async function devStatus(url: string): Promise<number> {
  const { config } = createApp({ DEV_USER: ANNA });
  return (await send(config, new Request(url))).status;
}

test("accepts the development identity on this machine only", async () => {
  expect(await devStatus("http://localhost:8797/api/snapshot")).toBe(200);
  expect(await devStatus("http://127.0.0.1:8797/api/snapshot")).toBe(200);
  expect(await devStatus("https://app.example.test/api/snapshot")).toBe(401);
  expect(await devStatus("http://localhost.example.test/api/snapshot")).toBe(401);
});

test("ignores the development identity outside development", async () => {
  vi.stubEnv("DEV", false);
  expect(await devStatus("http://localhost:8797/api/snapshot")).toBe(401);
});
