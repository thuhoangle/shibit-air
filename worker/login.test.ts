// @vitest-environment node
import { createHash } from "node:crypto";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Config } from "#worker/config.ts";
import {
  ANNA,
  GOOGLE_TOKEN,
  ORIGIN,
  type Outgoing,
  captureLogs,
  createApp,
  formOf,
  refused,
  send,
  stubNetwork,
} from "#worker/test-helpers.ts";

const GOOGLE_KEYS = "https://www.googleapis.com/oauth2/v3/certs";
const google = await generateKeyPair("RS256");
const stranger = await generateKeyPair("RS256");
const publicKey = { ...(await exportJWK(google.publicKey)), kid: "google-1", alg: "RS256" };

type Claims = Record<string, unknown>;

const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

function sign(claims: Claims, key = google.privateKey): Promise<string> {
  const usual = {
    iss: "https://accounts.google.com",
    aud: "client-id",
    sub: "invented-google-id",
    email: ANNA,
    email_verified: true,
    exp: inSeconds(600),
  };
  return new SignJWT({ ...usual, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "google-1" })
    .sign(key);
}

let logs: string[] = [];

beforeEach(() => {
  logs = captureLogs();
  stubNetwork();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function answerWith(token: unknown): Outgoing[] {
  return stubNetwork({ [GOOGLE_KEYS]: () => ({ keys: [publicKey] }), [GOOGLE_TOKEN]: () => token });
}

const setCookies = (response: Response) => response.headers.getSetCookie();
const pairOf = (setCookie = "") => setCookie.split(";")[0] ?? "";
const sessionIn = (response: Response) =>
  setCookies(response).find((line) => line.startsWith("__Host-session="));

async function start(config: Config) {
  const response = await send(config, new Request(`${ORIGIN}/api/login`));
  const url = new URL(response.headers.get("Location") ?? "");
  const query = Object.fromEntries(url.searchParams) as Record<string, string>;
  return { response, url, query, cookie: pairOf(setCookies(response)[0]) };
}

function finish(config: Config, cookie: string, query: Record<string, string>): Promise<Response> {
  const url = `${ORIGIN}/api/login/callback?${new URLSearchParams(query)}`;
  return send(config, new Request(url, { headers: { Cookie: cookie } }));
}

async function signIn(config: Config, claims: Claims = {}, key = google.privateKey) {
  const { query, cookie } = await start(config);
  answerWith({
    access_token: "access",
    id_token: await sign({ nonce: query["nonce"], ...claims }, key),
  });
  return finish(config, cookie, { state: query["state"] ?? "", code: "code-1" });
}

const sessionsIn = ({ sqlite }: ReturnType<typeof createApp>) =>
  sqlite.prepare("SELECT * FROM sessions").all();

test("asks Google only who the person is, and lets them pick the account", async () => {
  const app = createApp();
  const { response, url, query } = await start(app.config);
  expect(response.status).toBe(302);
  expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  expect(query).toMatchObject({
    client_id: "client-id",
    redirect_uri: `${ORIGIN}/api/login/callback`,
    response_type: "code",
    scope: "openid email",
    prompt: "select_account",
    code_challenge_method: "S256",
  });
  expect(query).not.toHaveProperty("access_type");
  expect(new Set([query["state"], query["nonce"], query["code_challenge"]]).size).toBe(3);
});

test("keeps an unfinished sign-in in the browser and never in the database", async () => {
  const { config, sqlite } = createApp();
  const database = vi.spyOn(sqlite, "prepare");
  const { response } = await start(config);
  expect(setCookies(response)).toEqual([
    expect.stringMatching(
      /^__Host-login=[\w.-]{131}; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=Lax$/,
    ),
  ]);
  await finish(config, "", { state: "x", code: "y" });
  expect(database).not.toHaveBeenCalled();
});

test("signs an invited person in, whatever the letter case of the address", async () => {
  const app = createApp();
  const response = await signIn(app.config, { email: ANNA.toUpperCase() });
  expect(response.headers.get("Location")).toBe("/");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(sessionIn(response)).toMatch(
    /^__Host-session=[\w-]{43}; Path=\/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/,
  );
  expect(setCookies(response)[0]).toMatch(/^__Host-login=; Path=\/; Max-Age=0;/);
  expect(sessionsIn(app)).toMatchObject([{ user_id: ANNA }]);

  const headers = { Cookie: pairOf(sessionIn(response)) };
  const snapshot = await send(app.config, new Request(`${ORIGIN}/api/snapshot`, { headers }));
  expect(snapshot.status).toBe(200);
});

test("proves to Google that the same browser started the sign-in", async () => {
  const { config } = createApp();
  const { query, cookie } = await start(config);
  const calls = answerWith({ id_token: await sign({ nonce: query["nonce"] }) });
  await finish(config, cookie, { state: query["state"] ?? "", code: "code-1" });
  const form = calls[0] ? formOf(calls[0]) : new URLSearchParams();
  expect(form.get("code")).toBe("code-1");
  expect(form.get("redirect_uri")).toBe(`${ORIGIN}/api/login/callback`);
  const challenge = createHash("sha256").update(form.get("code_verifier") ?? "");
  expect(challenge.digest("base64url")).toBe(query["code_challenge"]);
});

test.each([
  ["Google's short issuer name", { iss: "accounts.google.com" }],
  ["a verified address given as text", { email_verified: "true" }],
])("accepts %s", async (_, claims) => {
  expect(sessionIn(await signIn(createApp().config, claims))).toBeTruthy();
});

test.each<[string, Claims]>([
  ["for another app", { aud: "other-client" }],
  ["from another issuer", { iss: "https://accounts.example.test" }],
  ["that expired", { exp: inSeconds(-60) }],
  ["without an end", { exp: undefined }],
  ["from another sign-in", { nonce: "another" }],
  ["without a nonce", { nonce: undefined }],
  ["with an unverified address", { email_verified: false }],
  ["that does not say the address is verified", { email_verified: undefined }],
  ["without an address", { email: undefined }],
])("refuses an identity %s", async (_, claims) => {
  const app = createApp();
  const response = await signIn(app.config, claims);
  expect(response.headers.get("Location")).toBe("/?dang-nhap=unfinished");
  expect(sessionIn(response)).toBeUndefined();
  expect(sessionsIn(app)).toEqual([]);
});

test("refuses an identity signed with another key", async () => {
  const app = createApp();
  const response = await signIn(app.config, {}, stranger.privateKey);
  expect(response.headers.get("Location")).toBe("/?dang-nhap=unfinished");
  expect(sessionsIn(app)).toEqual([]);
});

test("gives an uninvited person a reason and no session", async () => {
  const app = createApp();
  const response = await signIn(app.config, { email: "eve@example.test" });
  expect(response.headers.get("Location")).toBe("/?dang-nhap=not-invited");
  expect(sessionIn(response)).toBeUndefined();
  expect(sessionsIn(app)).toEqual([]);
});

test("does not call Google for an answer this browser did not ask for", async () => {
  const app = createApp();
  const { query, cookie } = await start(app.config);
  const other = await start(app.config);
  const state = query["state"] ?? "";
  const calls = answerWith({});
  const answers = await Promise.all([
    finish(app.config, "", { state, code: "x" }),
    finish(app.config, other.cookie, { state, code: "x" }),
    finish(app.config, cookie, { state: "", code: "x" }),
    finish(app.config, "__Host-login=..", { state: "", code: "x" }),
    finish(app.config, cookie, { state, error: "access_denied" }),
  ]);
  for (const answer of answers) {
    expect(answer.headers.get("Location")).toBe("/?dang-nhap=unfinished");
    expect(sessionIn(answer)).toBeUndefined();
  }
  expect(calls).toEqual([]);
  expect(sessionsIn(app)).toEqual([]);
});

test("says so when Google refuses, without logging anything personal", async () => {
  const app = createApp();
  const { query, cookie } = await start(app.config);
  answerWith(refused("invalid_grant"));
  const response = await finish(app.config, cookie, {
    state: query["state"] ?? "",
    code: "code-1",
  });
  expect(response.headers.get("Location")).toBe("/?dang-nhap=unfinished");
  expect(logs).toEqual(["login-failed invalid_grant"]);
});

test("never logs who signed in or tried to", async () => {
  await signIn(createApp().config);
  await signIn(createApp().config, { email: "eve@example.test" });
  await signIn(createApp().config, { email_verified: false });
  expect(logs).toEqual(["login-failed Error"]);
});

test.each([{ GOOGLE_CLIENT_ID: "" }, { GOOGLE_CLIENT_SECRET: "" }])(
  "signs nobody in while %o is not set",
  async (overrides) => {
    const { config } = createApp(overrides);
    const begun = await send(config, new Request(`${ORIGIN}/api/login`));
    expect(begun.headers.get("Location")).toBe("/?dang-nhap=not-ready");
    const ended = await finish(config, "", { state: "x", code: "y" });
    expect(ended.headers.get("Location")).toBe("/?dang-nhap=not-ready");
  },
);

test.each(["/api/login/", "/api/login/other", "/api/loginx", "/api/LOGIN"])(
  "asks for a session on %s, which only looks like the sign-in",
  async (path) => {
    const response = await send(createApp().config, new Request(`${ORIGIN}${path}`));
    expect(response.status).toBe(401);
  },
);

test("only opens a sign-in with GET", async () => {
  const request = new Request(`${ORIGIN}/api/login`, { method: "POST" });
  expect((await send(createApp().config, request)).status).toBe(401);
});

test("the browser forgets an attempt once it is answered, so a code cannot be replayed", async () => {
  const app = createApp();
  const { query, cookie } = await start(app.config);
  const answer = { state: query["state"] ?? "", code: "code-1" };
  answerWith({ id_token: await sign({ nonce: query["nonce"] }) });
  const first = await finish(app.config, cookie, answer);
  expect(setCookies(first)[0]).toMatch(/^__Host-login=; .*Max-Age=0/);

  const calls = answerWith({ id_token: await sign({ nonce: query["nonce"] }) });
  const replayed = await finish(app.config, pairOf(setCookies(first)[0]), answer);
  expect(replayed.headers.get("Location")).toBe("/?dang-nhap=unfinished");
  expect(calls).toEqual([]);
  expect(sessionsIn(app)).toHaveLength(1);
});

test("a code Google has already seen opens no second session", async () => {
  const app = createApp();
  const { query, cookie } = await start(app.config);
  const answer = { state: query["state"] ?? "", code: "code-1" };
  answerWith({ id_token: await sign({ nonce: query["nonce"] }) });
  await finish(app.config, cookie, answer);
  answerWith(refused("invalid_grant"));
  expect(sessionIn(await finish(app.config, cookie, answer))).toBeUndefined();
  expect(sessionsIn(app)).toHaveLength(1);
});

test("an answer to an older tab leaves the newer tab's sign-in alone", async () => {
  const { config } = createApp();
  const older = await start(config);
  const newer = await start(config);
  const late = await finish(config, newer.cookie, { state: older.query["state"] ?? "", code: "x" });
  expect(late.headers.get("Location")).toBe("/?dang-nhap=unfinished");
  expect(setCookies(late)).toEqual([]);
  answerWith({ id_token: await sign({ nonce: newer.query["nonce"] }) });
  const answer = { state: newer.query["state"] ?? "", code: "code-1" };
  expect(sessionIn(await finish(config, newer.cookie, answer))).toBeTruthy();
});

test("a database that fails sends the person back to the app and not to bare text", async () => {
  const app = createApp();
  app.sqlite.exec("DROP TABLE sessions");
  const response = await signIn(app.config);
  expect(response.headers.get("Location")).toBe("/?dang-nhap=unfinished");
  expect(sessionIn(response)).toBeUndefined();
  expect(logs).toEqual(["login-failed Error"]);
});
