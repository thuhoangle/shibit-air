import { requestToken } from "google-health/token.ts";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { LoginFailure } from "#shared/login-failure.ts";
import { type Config, isInvited } from "#worker/config.ts";
import { cookie, readCookie } from "#worker/cookies.ts";
import { AUTH_URL, logFailure } from "#worker/google-access.ts";
import { redirect } from "#worker/http.ts";
import { isRandomText, randomText, sha256 } from "#worker/random.ts";
import { openSession } from "#worker/session.ts";

const LOGIN_COOKIE = "__Host-login";
const LOGIN_SECONDS = 10 * 60;
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

type Login = { readonly state: string; readonly verifier: string; readonly nonce: string };

const redirectUri = (origin: string): string => `${origin}/api/login/callback`;

const isConfigured = (config: Config): boolean =>
  Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);

const showFailure = (failure: LoginFailure): Response => redirect(`/?dang-nhap=${failure}`);

/** Forgets the attempt, so the same answer cannot be used twice. */
function endAttempt(response: Response, sessionCookie?: string): Response {
  response.headers.append("Set-Cookie", cookie(LOGIN_COOKIE, "", 0));
  if (sessionCookie) response.headers.append("Set-Cookie", sessionCookie);
  return response;
}

/** The cookie holds the whole attempt, so a stranger cannot make the app write to the database. */
export async function startLogin(config: Config, origin: string): Promise<Response> {
  if (!isConfigured(config)) return showFailure("not-ready");
  const [state, verifier, nonce] = [randomText(), randomText(), randomText()];
  const query = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    // Someone who picked an account that is not invited must be able to pick another.
    prompt: "select_account",
    scope: "openid email",
    state,
    nonce,
    code_challenge: await sha256(verifier),
    code_challenge_method: "S256",
  });
  const response = redirect(`${AUTH_URL}?${query}`);
  const attempt = [state, verifier, nonce].join(".");
  response.headers.append("Set-Cookie", cookie(LOGIN_COOKIE, attempt, LOGIN_SECONDS));
  return response;
}

function readLogin(request: Request): Login | null {
  const parts = (readCookie(request, LOGIN_COOKIE) ?? "").split(".");
  const [state = "", verifier = "", nonce = ""] = parts;
  return parts.length === 3 && parts.every(isRandomText) ? { state, verifier, nonce } : null;
}

async function verifiedEmail(config: Config, idToken: string, nonce: string): Promise<string> {
  const { payload } = await jwtVerify(idToken, googleKeys, {
    issuer: ISSUERS,
    audience: config.GOOGLE_CLIENT_ID,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "email", "nonce"],
  });
  const { email, email_verified: isVerified, nonce: givenNonce } = payload;
  if (givenNonce !== nonce) throw new Error("The nonce is from another sign-in");
  // Google documents this claim as a boolean and shows it as text in its own example.
  if (isVerified !== true && isVerified !== "true") throw new Error("Unverified email");
  if (typeof email !== "string") throw new Error("No email");
  return email.trim().toLowerCase();
}

async function readEmail(config: Config, url: URL, login: Login, code: string): Promise<string> {
  const { id_token: idToken = "" } = await requestToken(
    { clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET },
    {
      grant_type: "authorization_code",
      code,
      code_verifier: login.verifier,
      redirect_uri: redirectUri(url.origin),
    },
  );
  return verifiedEmail(config, idToken, login.nonce);
}

async function openFor(config: Config, url: URL, login: Login, code: string): Promise<Response> {
  try {
    const userId = await readEmail(config, url, login, code);
    if (!isInvited(config, userId)) return endAttempt(showFailure("not-invited"));
    return endAttempt(redirect("/"), await openSession(config.DB, userId));
  } catch (error) {
    logFailure("login-failed", error);
    return endAttempt(showFailure("unfinished"));
  }
}

export async function finishLogin(config: Config, request: Request, url: URL): Promise<Response> {
  if (!isConfigured(config)) return showFailure("not-ready");
  const login = readLogin(request);
  // An answer to an older tab must not end the attempt a newer tab is still making.
  if (!login || url.searchParams.get("state") !== login.state) return showFailure("unfinished");
  const code = url.searchParams.get("code");
  return code ? openFor(config, url, login, code) : endAttempt(showFailure("unfinished"));
}
