import { localDate } from "tinh-toan";
import { freshness } from "#app/derive/connection.ts";
import type { Health } from "#app/derive/health.ts";
import type { ConnectFailure } from "#shared/connect-failure.ts";
import { clockTime, shortDate } from "#shared/format.ts";
import type { CalendarLabel, CalendarSource, Connection } from "#shared/snapshot.ts";

export type Connect = { readonly label: string; readonly href: string };

export type CalendarRow = {
  readonly id: string;
  readonly name: string;
  readonly state: string;
  readonly isOn: boolean;
  /** The company said no, so the switch cannot do anything. */
  readonly isBlocked: boolean;
  readonly reconnect: Connect | null;
  readonly canDisconnect: boolean;
};

export type CalendarsView = {
  readonly rows: readonly CalendarRow[];
  /** What is being read now, and what that means for the other screens. */
  readonly summary: string;
  readonly connect: readonly Connect[];
};

export type HealthRow = {
  readonly title: string;
  readonly state: string;
  readonly connect: Connect | null;
};

const NAMES: Record<CalendarLabel, string> = {
  personal: "Lịch cá nhân",
  work: "Lịch công ty",
};
const LABELS = ["personal", "work"] as const satisfies readonly CalendarLabel[];

/** `14:12` today, `14:12, 24/12` on another day. */
function whenRead({ zone, today }: Health, at: number): string {
  const stamp = zone.stampAt(at);
  const date = localDate(stamp);
  return date === today ? clockTime(stamp) : `${clockTime(stamp)}, ${shortDate(date)}`;
}

function rowName(source: CalendarSource, all: readonly CalendarSource[]): string {
  const alike = all.filter(({ label }) => label === source.label);
  const name = NAMES[source.label];
  return alike.length > 1 ? `${name} ${alike.indexOf(source) + 1}` : name;
}

function rowState(
  health: Health,
  { connection, isOn, label, areNamesAllowed }: CalendarSource,
): string {
  if (connection.status === "blocked") {
    return label === "work" ? "Công ty chưa cho phép" : "Chưa được phép đọc";
  }
  if (connection.status === "sign-in-expired") return "Google đã hết hạn đăng nhập.";
  if (!isOn) return "Đang tắt";
  if (connection.status === "failing") return "Lần đọc gần nhất bị lỗi.";
  const read = `Đọc lúc ${whenRead(health, connection.lastSyncAt)}`;
  return areNamesAllowed === false ? `${read}, chỉ giờ bận` : read;
}

/** Signing in again asks Google for every permission once more, names included. */
function reconnectFor({ id, isOn, connection, areNamesAllowed }: CalendarSource): Connect | null {
  const href = `/api/connect/calendar?${new URLSearchParams({ id })}`;
  if (connection.status === "sign-in-expired" || connection.status === "failing") {
    return { label: "Liên kết lại", href };
  }
  return isOn && areNamesAllowed === false ? { label: "Hiện tên việc", href } : null;
}

function calendarRow(health: Health, source: CalendarSource): CalendarRow {
  const { calendars, source: origin } = health.snapshot;
  const { id, isOn, connection } = source;
  const isReal = origin === "real";
  const isBlocked = connection.status === "blocked";
  return {
    id,
    name: rowName(source, calendars),
    state: rowState(health, source),
    isOn: isOn && !isBlocked,
    isBlocked,
    reconnect: isReal ? reconnectFor(source) : null,
    canDisconnect: isReal,
  };
}

/** Calendars whose busy times can count: switched on and not refused by the company. */
export function readableCalendars({ snapshot }: Health): readonly CalendarSource[] {
  return snapshot.calendars.filter(
    ({ isOn, connection }) => isOn && connection.status !== "blocked",
  );
}

function summaryOf(health: Health): string {
  const total = health.snapshot.calendars.length;
  const reading = readableCalendars(health);
  if (total === 0) return "Chưa liên kết lịch nào. Giờ ngủ tính theo giờ dậy quen.";
  if (reading.length === 0) {
    return "Chưa đọc lịch nào. Giờ ngủ tính theo giờ dậy quen, còn màn Công việc tạm trống.";
  }
  if (reading.some(({ connection }) => connection.status !== "ok")) {
    return "Có lịch chưa đọc được giờ mới, nên app tạm dùng giờ đã lưu.";
  }
  const labels = new Set(reading.map(({ label }) => label));
  if (labels.size === 1) {
    return labels.has("work")
      ? "Chỉ đọc lịch công ty. Việc riêng không được tính."
      : "Chỉ đọc lịch cá nhân. Giờ họp công ty không được tính.";
  }
  const count = reading.length === 2 && total === 2 ? "cả hai" : `${reading.length} lịch`;
  return `Đang đọc ${count}, gộp thành một lịch chung.`;
}

export function calendarsView(health: Health): CalendarsView {
  const { calendars, source } = health.snapshot;
  const verb = calendars.length === 0 ? "Liên kết" : "Thêm";
  return {
    rows: calendars.map((calendar) => calendarRow(health, calendar)),
    summary: summaryOf(health),
    connect:
      source === "sample"
        ? []
        : LABELS.map((label) => ({
            label: `${verb} ${NAMES[label].toLowerCase()}`,
            href: `/api/connect/calendar?label=${label}`,
          })),
  };
}

const HEALTH_STATE: Record<ReturnType<typeof freshness>, string> = {
  fresh: "Giấc ngủ, tim, vận động",
  stale: "Hơn nửa ngày chưa có số mới. Mở app Google Health để vòng gửi số.",
  never: "Chưa liên kết",
  expired: "Google đã hết hạn đăng nhập.",
  failing: "Lần lấy số gần nhất bị lỗi.",
};

function lastSync(connection: Connection): number | null {
  return connection.status === "never-connected" ? null : connection.lastSyncAt;
}

export function healthRow(health: Health): HealthRow {
  const { source, healthConnection } = health.snapshot;
  const state = freshness(healthConnection, health.now.at);
  const at = lastSync(healthConnection);
  const isWorking = state === "fresh" || state === "stale";
  const title = at === null ? "Chưa có dữ liệu" : `Dữ liệu mới lúc ${whenRead(health, at)}`;
  return {
    title: source === "sample" ? "Đây là số liệu mẫu" : title,
    state: HEALTH_STATE[state],
    connect:
      source === "sample" || isWorking
        ? null
        : { label: state === "never" ? "Liên kết" : "Liên kết lại", href: "/api/connect/health" },
  };
}

const CONNECT_ERRORS: Readonly<Record<ConnectFailure, string>> = {
  "not-configured": "App chưa được cài để liên kết với Google, nên chưa liên kết được.",
  state: "Lần liên kết này đã quá hạn. Bấm liên kết thêm lần nữa nhé.",
  "not-granted": "Trang Google chưa cho phép liên kết. Khi nào muốn liên kết thì bấm lại nhé.",
  blocked:
    "Công ty không cho app này liên kết vào tài khoản đó. Bạn có thể liên kết tài khoản khác.",
  google: "Chưa liên kết được với Google. Thử lại sau ít phút nhé.",
  "missing-scopes": "Google chưa nhận đủ quyền. Liên kết lại và chọn hết các ô nhé.",
  "no-refresh-token": "Google chưa cho app giữ liên kết lâu dài. Bấm liên kết thêm lần nữa nhé.",
  removed: "Lịch này đã được ngắt khỏi app. Muốn dùng lại thì thêm lịch mới nhé.",
};

const isConnectFailure = (code: string): code is ConnectFailure =>
  Object.hasOwn(CONNECT_ERRORS, code);

/** One sentence for the code a failed connection comes back with. */
export function connectError(code: string | null): string | null {
  if (!code) return null;
  return isConnectFailure(code)
    ? CONNECT_ERRORS[code]
    : "Chưa liên kết được. Thử lại sau ít phút nhé.";
}
