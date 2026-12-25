import type { Request } from "google-health/api.ts";

/** Google's own id for the person in its health data, which any health permission may read. */
export async function readHealthUserId(request: Request): Promise<string> {
  const { healthUserId } = (await request("identity")).body;
  if (typeof healthUserId !== "string" || healthUserId === "") {
    throw new Error("Google did not say whose health data this is");
  }
  return healthUserId;
}
