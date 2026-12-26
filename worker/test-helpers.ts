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
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
    TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"),
    PUSH_KEY: "",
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

export async function runCron(config: Config, now = Date.now(), cron = "7 * * * *"): Promise<void> {
  await worker.scheduled({ scheduledTime: now, cron } as never, config as never, {} as never);
}

export type Outgoing = { readonly url: URL; readonly init: RequestInit | undefined };
type Reply = (outgoing: Outgoing) => unknown;

/** Stands in for every outside server. Replies are looked up by the start of the URL. */
export function stubNetwork(replies: Readonly<Record<string, Reply>> = {}): Outgoing[] {
  const calls: Outgoing[] = [];
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    if (url.href === `${TEAM}/cdn-cgi/access/certs`) return Response.json({ keys: [publicKey] });
    calls.push({ url, init });
    const start = Object.keys(replies)
      .toSorted((a, b) => b.length - a.length)
      .find((prefix) => url.href.startsWith(prefix));
    if (!start) throw new Error(`Unexpected request to ${url.href}`);
    const reply = await replies[start]?.({ url, init });
    return reply instanceof Response ? reply : Response.json(reply);
  });
  return calls;
}

export const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
export const GOOGLE_FREE_BUSY = "https://www.googleapis.com/calendar/v3/freeBusy";
export const GOOGLE_EVENTS = "https://www.googleapis.com/calendar/v3/calendars/";
export const GOOGLE_IDENTITY = "https://health.googleapis.com/v4/users/me/identity";
export const GOOGLE_DEVICES = "https://health.googleapis.com/v4/users/me/pairedDevices";
export const GOOGLE_HEALTH = "https://health.googleapis.com/v4/users/me/dataTypes/";

export const formOf = ({ init }: Outgoing): URLSearchParams => init?.body as URLSearchParams;
export const refused = (error: string) => Response.json({ error }, { status: 400 });

/** Silences the console and returns the lines written to it. */
export function captureLogs(): string[] {
  const lines: string[] = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...parts) => void lines.push(parts.join(" ")));
  }
  return lines;
}
