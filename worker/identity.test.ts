// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Config } from "#worker/config.ts";
import { ROUTES } from "#worker/routes.ts";
import {
  ANNA,
  BINH,
  ORIGIN,
  createApp,
  send,
  sessionOf,
  stubNetwork,
} from "#worker/test-helpers.ts";

beforeEach(() => {
  stubNetwork();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const ask = (config: Config, cookie: string, path = "/api/snapshot") =>
  send(config, new Request(`${ORIGIN}${path}`, { headers: { Cookie: cookie } }));

async function statusWith(change: (cookie: string) => string): Promise<number> {
  const { config } = createApp();
  return (await ask(config, change(await sessionOf(ANNA, config)))).status;
}

test("lets a signed-in person in, among cookies from elsewhere", async () => {
  expect(await statusWith((cookie) => cookie)).toBe(200);
  expect(await statusWith((cookie) => `a=1; ${cookie}; b=2`)).toBe(200);
});

test("refuses a request without a session, on unknown paths too", async () => {
  const { config } = createApp();
  const response = await send(config, new Request(`${ORIGIN}/api/nothing-here`));
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "sign-in-required" });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

test.each([
  ["a made-up session", () => `__Host-session=${"A".repeat(43)}`],
  ["an empty session", () => "__Host-session="],
  ["a shortened session", (cookie: string) => cookie.slice(0, -1)],
  ["a session under another name", (cookie: string) => cookie.replace("__Host-", "")],
  ["SQL in place of a session", () => "__Host-session=' OR 1=1 --"],
])("refuses %s", async (_, change) => {
  expect(await statusWith(change)).toBe(401);
});

test("does not ask the database about a cookie that cannot be a session", async () => {
  const { config, sqlite } = createApp();
  const database = vi.spyOn(sqlite, "prepare");
  expect((await ask(config, "__Host-session=short")).status).toBe(401);
  expect((await ask(config, "")).status).toBe(401);
  expect(database).not.toHaveBeenCalled();
});

test("refuses the stored form of a session, which is only its hash", async () => {
  const { config, sqlite } = createApp();
  const cookie = await sessionOf(ANNA, config);
  const row = sqlite.prepare("SELECT * FROM sessions").get();
  expect(cookie).not.toContain(row?.["token_hash"]);
  expect((await ask(config, `__Host-session=${row?.["token_hash"]}`)).status).toBe(401);
});

test("ends a session after thirty days and then removes it", async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 1), toFake: ["Date"] });
  const { config, sqlite } = createApp();
  const cookie = await sessionOf(ANNA, config);
  vi.setSystemTime(Date.UTC(2026, 11, 30, 23, 59));
  expect((await ask(config, cookie)).status).toBe(200);
  vi.setSystemTime(Date.UTC(2026, 11, 31));
  expect((await ask(config, cookie)).status).toBe(401);
  await sessionOf(BINH, config);
  expect(sqlite.prepare("SELECT user_id FROM sessions").all()).toEqual([{ user_id: BINH }]);
});

test("ends open sessions of someone taken off the list", async () => {
  const { config } = createApp();
  const cookie = await sessionOf(ANNA, config);
  const response = await ask({ ...config, ALLOWED_EMAILS: BINH }, cookie);
  expect(response.status).toBe(403);
});

test("sends a refused page back to the app, where signing in is offered", async () => {
  const { config } = createApp();
  const headers = { "Sec-Fetch-Mode": "navigate" };
  const response = await send(config, new Request(`${ORIGIN}/api/connect/health`, { headers }));
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe("/");
});

const EVERY_ROUTE = ROUTES.flatMap(({ path, methods }) =>
  Object.keys(methods).map((method) => `${method} /api/${path.replace(/:\w+/g, "2026-12-20")}`),
);

test("knows every route there is", () => {
  expect(EVERY_ROUTE).toContain("GET /api/snapshot");
  expect(EVERY_ROUTE).toContain("DELETE /api/session");
  expect(EVERY_ROUTE.length).toBeGreaterThanOrEqual(17);
});

test.each(EVERY_ROUTE)("refuses a stranger on %s", async (target) => {
  const { config, sqlite } = createApp();
  const database = vi.spyOn(sqlite, "prepare");
  const [method = "", path = ""] = target.split(" ");
  const response = await send(config, new Request(`${ORIGIN}${path}`, { method }));
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "sign-in-required" });
  expect(database).not.toHaveBeenCalled();
});

test.each(EVERY_ROUTE)("refuses an uninvited person on %s", async (target) => {
  const { config, sqlite } = createApp();
  const calls = stubNetwork();
  const cookie = await sessionOf("eve@example.test", config);
  const database = vi.spyOn(sqlite, "prepare");
  const [method = "", path = ""] = target.split(" ");
  const headers = { Cookie: cookie, Origin: ORIGIN };
  const response = await send(config, new Request(`${ORIGIN}${path}`, { method, headers }));
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "not-invited" });
  expect(database.mock.calls.flat()).toEqual([expect.stringContaining("FROM sessions")]);
  expect(calls).toEqual([]);
});

test("signing out ends this browser's session and no other", async () => {
  const { config, sqlite } = createApp();
  const [phone, laptop] = [await sessionOf(ANNA, config), await sessionOf(ANNA, config)];
  const signOut = (origin: string) => {
    const headers = { Cookie: phone, Origin: origin };
    return send(config, new Request(`${ORIGIN}/api/session`, { method: "DELETE", headers }));
  };
  expect((await signOut("https://other.example.test")).status).toBe(403);
  expect((await ask(config, phone)).status).toBe(200);

  const response = await signOut(ORIGIN);
  expect(response.status).toBe(204);
  expect(response.headers.getSetCookie()).toEqual([
    "__Host-session=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax",
  ]);
  expect((await ask(config, phone)).status).toBe(401);
  expect((await ask(config, laptop)).status).toBe(200);
  expect(sqlite.prepare("SELECT * FROM sessions").all()).toHaveLength(1);
});

test("invites nobody when the list is empty", async () => {
  const { config } = createApp({ ALLOWED_EMAILS: "" });
  expect((await ask(config, await sessionOf(ANNA, config))).status).toBe(403);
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
