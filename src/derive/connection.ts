import type { Health } from "#app/derive/health.ts";
import type { Connection } from "#shared/snapshot.ts";

const STALE_AFTER_HOURS = 12;
const HOUR_MS = 3_600_000;

export type Freshness = "fresh" | "stale" | "never" | "expired" | "failing";

export function freshness(connection: Connection, now: number): Freshness {
  if (connection.status === "never-connected") return "never";
  if (connection.status === "sign-in-expired") return "expired";
  if (connection.status === "failing") return "failing";
  return now - connection.lastSyncAt > STALE_AFTER_HOURS * HOUR_MS ? "stale" : "fresh";
}

/** One line for the top of a screen, or null when health data is up to date. */
export function connectionNotice({ snapshot, now }: Health, isOnSettings: boolean): string | null {
  switch (freshness(snapshot.healthConnection, now.at)) {
    case "fresh":
      return null;
    case "never":
      return isOnSettings
        ? "Chưa nối Google Health. Bấm Nối ở cuối màn này."
        : "Chưa nối Google Health. Mở Cài đặt để nối.";
    case "expired":
      return "Google đã hết phiên đăng nhập. Số đang xem là số cũ.";
    case "failing":
      return "Lần lấy số gần nhất bị lỗi. Số đang xem có thể cũ.";
    case "stale":
      return "Hơn nửa ngày chưa có số mới. Mở app Google Health để vòng gửi số.";
  }
}
