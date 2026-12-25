import { createRequest } from "google-health/api.ts";
import { readHealthUserId } from "google-health/identity.ts";
import { type TokenResponse, requestToken } from "google-health/token.ts";
import type { ConnectFailure } from "#shared/connect-failure.ts";
import type { Config } from "#worker/config.ts";
import { logFailure, statusAfter } from "#worker/google-access.ts";
import { type HealthGrant, saveHealthConnection } from "#worker/health-connection.ts";
import { redirect } from "#worker/http.ts";
import { syncHealth } from "#worker/sync.ts";
import { hasTokenKey } from "#worker/token-box.ts";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const SIGN_IN_MS = 10 * 60_000;
const SCOPE_ROOT = "https://www.googleapis.com/auth/";
const REQUIRED_SCOPES = [
  `${SCOPE_ROOT}googlehealth.sleep.readonly`,
  `${SCOPE_ROOT}googlehealth.health_metrics_and_measurements.readonly`,
  `${SCOPE_ROOT}googlehealth.activity_and_fitness.readonly`,
];
/** Only tells when the band last sent its data. Refusing it leaves the rest working. */
const BAND_SCOPE = `${SCOPE_ROOT}googlehealth.settings.readonly`;

type SignIn = { readonly verifier: string };

function base64Url(bytes: Uint8Array): string {
  const text = btoa(String.fromCodePoint(...bytes));
  return text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

const randomText = (): string => base64Url(crypto.getRandomValues(new Uint8Array(32)));

async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

const redirectUri = (origin: string): string => `${origin}/api/connect/callback`;

function isConfigured(config: Config): boolean {
  const hasClient = Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);
  return config.DATA_SOURCE === "real" && hasClient && hasTokenKey(config);
}

const backToSettings = (failure: ConnectFailure | null): Response =>
  redirect(failure ? `/cai-dat?loi=${failure}` : "/cai-dat");

async function storeSignIn(db: D1Database, userId: string, state: string): Promise<string> {
  const verifier = randomText();
  await db
    .prepare(
      `INSERT OR REPLACE INTO sign_ins (user_id, state, verifier, expires_at)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(userId, state, verifier, Date.now() + SIGN_IN_MS)
    .run();
  return verifier;
}

export async function startSignIn(
  config: Config,
  userId: string,
  origin: string,
): Promise<Response> {
  if (!isConfigured(config)) return backToSettings("not-configured");
  const state = randomText();
  const verifier = await storeSignIn(config.DB, userId, state);
  const query = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    access_type: "offline",
    // Lets a person pick a second account instead of silently reusing the one signed in.
    prompt: "consent select_account",
    scope: [...REQUIRED_SCOPES, BAND_SCOPE].join(" "),
    state,
    code_challenge: await challengeOf(verifier),
    code_challenge_method: "S256",
  });
  return redirect(`${AUTH_URL}?${query}`);
}

/** Each state works once, for ten minutes, and only for the person who started the sign-in. */
function takeSignIn(db: D1Database, userId: string, state: string): Promise<SignIn | null> {
  return db
    .prepare(
      `DELETE FROM sign_ins WHERE user_id = ? AND state = ? AND expires_at > ?
       RETURNING verifier`,
    )
    .bind(userId, state, Date.now())
    .first<SignIn>();
}

type Exchange = HealthGrant | { readonly failure: ConnectFailure };

async function checkGrant(response: TokenResponse): Promise<Exchange> {
  const granted = new Set((response.scope ?? "").split(" "));
  if (!REQUIRED_SCOPES.every((scope) => granted.has(scope))) return { failure: "missing-scopes" };
  const { refresh_token: refreshToken } = response;
  if (!refreshToken) return { failure: "no-refresh-token" };
  const healthUserId = await readHealthUserId(createRequest(response.access_token));
  return { refreshToken, healthUserId };
}

async function exchangeCode(
  config: Config,
  url: URL,
  signIn: SignIn,
  code: string,
): Promise<Exchange> {
  try {
    const response = await requestToken(
      { clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET },
      {
        grant_type: "authorization_code",
        code,
        code_verifier: signIn.verifier,
        redirect_uri: redirectUri(url.origin),
      },
    );
    return await checkGrant(response);
  } catch (error) {
    logFailure("sign-in-failed", error);
    return { failure: statusAfter(error) === "blocked" ? "blocked" : "google" };
  }
}

async function completeSignIn(
  config: Config,
  userId: string,
  url: URL,
): Promise<ConnectFailure | null> {
  if (!isConfigured(config)) return "not-configured";
  const signIn = await takeSignIn(config.DB, userId, url.searchParams.get("state") ?? "");
  if (!signIn) return "state";
  const code = url.searchParams.get("code");
  if (!code) return "not-granted";
  const exchange = await exchangeCode(config, url, signIn, code);
  if ("failure" in exchange) return exchange.failure;
  const connection = await saveHealthConnection(config, userId, exchange);
  await syncHealth(config, connection, new Date());
  return null;
}

export async function finishSignIn(config: Config, userId: string, url: URL): Promise<Response> {
  return backToSettings(await completeSignIn(config, userId, url));
}
