import { TokenError, type TokenResponse, requestToken } from "google-health/token.ts";
import type { Config } from "#worker/config.ts";
import { type TokenOwner, openToken } from "#worker/token-box.ts";

export const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";

export type FailedStatus = "failing" | "sign-in-expired" | "blocked";

/** Allows reading events, names included, on calendars the person owns. Asked for, never needed. */
export const EVENT_NAMES_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned.readonly";

export const grantedScopes = ({ scope = "" }: TokenResponse): ReadonlySet<string> =>
  new Set(scope.split(" "));

export async function requestAccess(
  config: Config,
  owner: TokenOwner,
  sealedToken: string,
): Promise<TokenResponse> {
  return requestToken(
    { clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET },
    { grant_type: "refresh_token", refresh_token: await openToken(config, owner, sealedToken) },
  );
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
