import { createRemoteJWKSet, jwtVerify } from "jose";
import { type Config, isInvited } from "#worker/config.ts";
import { HttpError } from "#worker/http.ts";

type AccessKeys = { readonly domain: string; readonly keys: ReturnType<typeof createRemoteJWKSet> };

let cached: AccessKeys | undefined;

function keysOf(domain: string): AccessKeys["keys"] {
  if (cached?.domain !== domain) {
    cached = { domain, keys: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", domain)) };
  }
  return cached.keys;
}

async function accessEmail(request: Request, config: Config): Promise<string | null> {
  const { ACCESS_TEAM_DOMAIN: issuer, ACCESS_AUD: audience } = config;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  // jose skips the issuer check when it is given an empty string.
  if (!issuer || !audience || !token) return null;
  try {
    const { payload } = await jwtVerify(token, keysOf(issuer), {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "email"],
    });
    return typeof payload["email"] === "string" ? payload["email"] : null;
  } catch (error) {
    console.warn("access-token-refused", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

function isOnThisMachine(request: Request): boolean {
  return ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
}

async function verifiedEmail(request: Request, config: Config): Promise<string | null> {
  if (import.meta.env.DEV && config.DEV_USER && isOnThisMachine(request)) return config.DEV_USER;
  return accessEmail(request, config);
}

/** Returns the user_id every stored row is keyed by. */
export async function identify(request: Request, config: Config): Promise<string> {
  const email = await verifiedEmail(request, config);
  if (!email) throw new HttpError(401, "sign-in-required");
  const userId = email.trim().toLowerCase();
  if (!isInvited(config, userId)) throw new HttpError(403, "not-invited");
  return userId;
}
