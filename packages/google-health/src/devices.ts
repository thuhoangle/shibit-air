import { type Fetched, type Request, collect } from "google-health/api.ts";

export interface Tracker {
  lastSyncTime?: string;
}

interface RawPairedDevice {
  deviceType?: string;
  lastSyncTime?: string;
}

/** Google also returns the MAC address and device ids; only the sync time leaves this function. */
export async function readTrackers(request: Request): Promise<Fetched<Tracker>> {
  const devices = await collect<RawPairedDevice>("pairedDevices", (pageToken) =>
    request(`pairedDevices${pageToken ? `?${new URLSearchParams({ pageToken })}` : ""}`),
  );
  if (devices.status !== "ok") return devices;
  const items = devices.items
    .filter(({ deviceType }) => deviceType === "TRACKER")
    .map(({ lastSyncTime }) => (lastSyncTime ? { lastSyncTime } : {}));
  const { bytes, pages } = devices;
  return items.length > 0
    ? { status: "ok", items, bytes, pages }
    : { status: "empty", items: [], bytes, pages };
}

export function newestSync(trackers: Tracker[]): string | undefined {
  return trackers
    .flatMap(({ lastSyncTime }) => lastSyncTime ?? [])
    .toSorted((a, b) => Date.parse(b) - Date.parse(a))[0];
}
