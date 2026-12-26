import { type Config, isInvited } from "#worker/config.ts";
import { HttpError } from "#worker/http.ts";
import { readSession } from "#worker/session.ts";

function isOnThisMachine(request: Request): boolean {
  return ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
}

async function verifiedEmail(request: Request, config: Config): Promise<string | null> {
  if (import.meta.env.DEV && config.DEV_USER && isOnThisMachine(request)) return config.DEV_USER;
  return readSession(config.DB, request);
}

/** Returns the user_id every stored row is keyed by. */
export async function identify(request: Request, config: Config): Promise<string> {
  const email = await verifiedEmail(request, config);
  if (!email) throw new HttpError(401, "sign-in-required");
  const userId = email.trim().toLowerCase();
  // Checked on every request, so removing someone from the list ends their open sessions too.
  if (!isInvited(config, userId)) throw new HttpError(403, "not-invited");
  return userId;
}
