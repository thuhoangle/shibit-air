import { localDate } from "tinh-toan";
import type { Health, MissedRead } from "#app/derive/health.ts";
import { clockTime, shortDate } from "#shared/format.ts";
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

function lastSync({ snapshot, zone }: Health) {
  const { healthConnection } = snapshot;
  if (healthConnection.status === "never-connected" || healthConnection.lastSyncAt === null) {
    return null;
  }
  return zone.stampAt(healthConnection.lastSyncAt);
}

/** `13:05` when today's numbers stopped then, or null while they are still coming in. */
export function outdatedSince(health: Health): string | null {
  const { missedRead, snapshot, now, today } = health;
  if (!missedRead && freshness(snapshot.healthConnection, now.at) === "fresh") return null;
  const last = lastSync(health);
  return last && localDate(last) === today ? clockTime(last) : null;
}

function savedWords(health: Health): string {
  const last = lastSync(health);
  if (!last) return "";
  const date = localDate(last);
  const day = date === health.today ? "hôm nay" : `ngày ${shortDate(date)}`;
  return `Bạn đang xem số lưu lúc ${clockTime(last)} ${day}. `;
}

type Problem = {
  readonly title: string;
  readonly next: string;
  readonly action: { readonly label: string; readonly href: string } | null;
};

const MISSED: Record<MissedRead, Problem> = {
  offline: { title: "Đang mất mạng", next: "Có mạng lại, app tự cập nhật.", action: null },
  "signed-out": {
    title: "App đã hết hạn đăng nhập",
    next: "Đăng nhập lại để xem số mới.",
    action: { label: "Đăng nhập lại", href: "/api/login" },
  },
  failed: {
    title: "Chưa lấy được số mới",
    next: "Mở lại app sau ít phút để thử lại.",
    action: null,
  },
};

const EXPIRED: Problem = {
  title: "Google đã hết hạn đăng nhập",
  next: "Liên kết lại thì số cũ vẫn còn.",
  action: { label: "Liên kết lại Google", href: "/api/connect/health" },
};

export type ConnectionCard = Pick<Problem, "title" | "action"> & { readonly note: string };

/** Tells why the numbers stopped, and how to get new ones. */
export function connectionCard(health: Health): ConnectionCard | null {
  const { missedRead, snapshot } = health;
  const isExpired = snapshot.healthConnection.status === "sign-in-expired";
  const problem = missedRead ? MISSED[missedRead] : isExpired ? EXPIRED : null;
  if (!problem) return null;
  const { title, next, action } = problem;
  return { title, note: `${savedWords(health)}${next}`, action };
}

export type Notice = { readonly text: string; readonly isForSettings: boolean };

const forSettings = (text: string): Notice => ({ text, isForSettings: true });

/** One line for the top of a screen, or null when health data is up to date. */
export function connectionNotice(health: Health, isOnSettings: boolean): Notice | null {
  const { snapshot, now, missedRead } = health;
  if (missedRead) {
    const { title, next } = MISSED[missedRead];
    return { text: `${title}. ${savedWords(health)}${next}`, isForSettings: false };
  }
  switch (freshness(snapshot.healthConnection, now.at)) {
    case "fresh":
      return null;
    case "never":
      return forSettings(
        isOnSettings
          ? "Chưa liên kết Google Health. Bấm Liên kết ở cuối màn này."
          : "Chưa liên kết Google Health. Mở Cài đặt để liên kết.",
      );
    case "expired":
      return forSettings("Google đã hết hạn đăng nhập. Số đang xem là số cũ.");
    case "failing":
      return forSettings("Lần lấy số gần nhất bị lỗi. Số đang xem có thể cũ.");
    case "stale":
      return forSettings("Hơn nửa ngày chưa có số mới. Mở app Google Health để vòng gửi số.");
  }
}
