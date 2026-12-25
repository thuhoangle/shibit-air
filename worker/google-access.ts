import { TokenError, requestToken } from "google-health/token.ts";
import type { Config } from "#worker/config.ts";
import { type TokenOwner, openToken } from "#worker/token-box.ts";

export type FailedStatus = "failing" | "sign-in-expired" | "blocked";

export async function requestAccessToken(
  config: Config,
  owner: TokenOwner,
  sealedToken: string,
): Promise<string> {
  const response = await requestToken(
    { clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET },
    { grant_type: "refresh_token", refresh_token: await openToken(config, owner, sealedToken) },
  );
  return response.access_token;
}

export function statusAfter(error: unknown): FailedStatus {
  if (!(error instanceof TokenError)) return "failing";
  if (error.code === "invalid_grant") return "sign-in-expired";
  return error.code === "admin_policy_enforced" ? "blocked" : "failing";
}

/** Google's messages can carry details, so only the kind of failure is logged. */
export function logFailure(event: string, error: unknown): void {
  const name = error instanceof Error ? error.name : "unknown";
  console.warn(event, error instanceof TokenError ? error.code : name);
}
