import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { vi } from "vitest";
import type { Snapshot } from "#shared/snapshot.ts";
import type { Config } from "#worker/config.ts";
import { createFakeD1 } from "#worker/fake-d1.ts";
import worker from "#worker/index.ts";

export const ORIGIN = "https://app.example.test";
export const TEAM = "https://team.cloudflareaccess.com";
export const AUDIENCE = "app-audience";
export const ANNA = "anna@example.test";
export const BINH = "binh@example.test";

const accessKeys = await generateKeyPair("RS256", { extractable: true });
const publicKey = { ...(await exportJWK(accessKeys.publicKey)), kid: "key-1", alg: "RS256" };

export function createApp(overrides: Partial<Config> = {}) {
  const { db, sqlite } = createFakeD1();
  const config = {
    DB: db,
    DATA_SOURCE: "real",
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUDIENCE,
    DEV_USER: "",
    ALLOWED_EMAILS: `Anna@example.test, ${BINH}`,
    ...overrides,
  } as Config;
  return { config, sqlite };
}

type TokenOptions = {
  readonly key?: CryptoKey;
  readonly issuer?: string;
  readonly audience?: string;
  readonly expiresAt?: number;
};

export function signAccessToken(claims: object, options: TokenOptions = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "key-1" })
    .setIssuer(options.issuer ?? TEAM)
    .setAudience(options.audience ?? AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(options.expiresAt ?? now + 600)
    .sign(options.key ?? accessKeys.privateKey);
}

export function send(config: Config, request: Request): Promise<Response> {
  return worker.fetch(request as never, config as never, {} as never) as Promise<Response>;
}

type CallOptions = { readonly body?: unknown; readonly origin?: string | null };

export async function callAs(
  email: string,
  config: Config,
  target: `${string} /api/${string}`,
  { body, origin = ORIGIN }: CallOptions = {},
): Promise<Response> {
  const [method = "GET", path = ""] = target.split(" ");
  const headers = new Headers({ "Cf-Access-Jwt-Assertion": await signAccessToken({ email }) });
  if (origin !== null) headers.set("Origin", origin);
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const init = { method, headers, ...(body === undefined ? {} : { body: text }) };
  return send(config, new Request(`${ORIGIN}${path}`, init));
}

export async function snapshotOf(email: string, config: Config): Promise<Snapshot> {
  const response = await callAs(email, config, "GET /api/snapshot");
  return (await response.json()) as Snapshot;
}

/** Serves the keys of the sign-in service and refuses every other outside request. */
export function stubNetwork(): void {
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const { href } = new URL(input);
    if (href === `${TEAM}/cdn-cgi/access/certs`) return Response.json({ keys: [publicKey] });
    throw new Error(`Unexpected request to ${href}`);
  });
}
