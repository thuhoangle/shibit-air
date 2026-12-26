import { type LocalDate, localDate, localMinuteOfDay } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { freshness } from "#app/derive/connection.ts";
import type { Health } from "#app/derive/health.ts";
import { type Schedule, readSchedule } from "#app/derive/schedule.ts";
import { clockTime, shortDate } from "#shared/format.ts";
import type { CalendarLabel, CalendarSource, Connection } from "#shared/snapshot.ts";

const CALENDAR_NAMES: Record<CalendarLabel, string> = {
  personal: "Lịch cá nhân",
  work: "Lịch công ty",
};

const CALENDAR_NOTES: Record<Schedule["status"], readonly string[]> = {
  "not-connected": ["Chưa liên kết lịch nào."],
  "all-off": ["Các lịch đang tắt."],
  ok: [],
};

export type DataFreshness = {
  readonly title: string;
  readonly note: string;
  /** Connecting or signing in again is done in Cài đặt. */
  readonly needsSettings: boolean;
};

type Source = {
  readonly name: string;
  readonly connection: Connection | CalendarSource["connection"];
};

function syncTime({ zone, today }: Health, at: number): string {
  const stamp = zone.stampAt(at);
  const date = localDate(stamp);
  return date === today ? clockTime(stamp) : `${clockTime(stamp)} ngày ${shortDate(date)}`;
}

function describe(health: Health, { name, connection }: Source): string {
  if (connection.status === "never-connected") return `${name} chưa liên kết.`;
  if (connection.status === "blocked") return `${name} bị công ty chặn.`;
  const at = connection.lastSyncAt;
  const last = at === null ? "chưa lấy được số nào" : `lấy số lần cuối lúc ${syncTime(health, at)}`;
  if (connection.status === "ok") return `${name} ${last}.`;
  const problem = connection.status === "failing" ? "bị lỗi lần gần nhất" : "đã hết hạn đăng nhập";
  return `${name} ${problem}, ${last}.`;
}

/** The latest date with sleep or a value measured during sleep. */
function newestNight({ nights, snapshot }: Health): LocalDate | null {
  const dates = [...nights, ...Object.values(snapshot.daily).flat()].map(({ date }) => date);
  return dates.toSorted().at(-1) ?? null;
}

/** A sync can succeed and bring nothing, so the nights themselves tell whether the data is new. */
function lacksLastNight(health: Health, newest: LocalDate | null): boolean {
  const { now, today, snapshot } = health;
  const isAwake = localMinuteOfDay(now) >= snapshot.settings.normalWakeMinute;
  return newest === null || newest < (isAwake ? today : addDays(today, -1));
}

function nightText(newest: LocalDate | null): string {
  return newest ? `Đêm gần nhất có số là sáng ${shortDate(newest)}` : "Chưa có số của đêm nào";
}

const SEND_NIGHTS = "Nếu có đeo vòng khi ngủ, mở app Google Health trên iPhone để vòng gửi số.";

function withoutLastNight(health: Health, syncedAt: number): DataFreshness {
  const newest = newestNight(health);
  return {
    title: nightText(newest),
    note: [
      `App lấy số lần cuối lúc ${syncTime(health, syncedAt)} mà chưa thấy đêm nào${newest ? " mới hơn" : ""}.`,
      ...CALENDAR_NOTES[readSchedule(health).status],
      SEND_NIGHTS,
    ].join(" "),
    needsSettings: false,
  };
}

function stateOf({ connection }: Source, now: number) {
  return connection.status === "blocked" ? "blocked" : freshness(connection, now);
}

function allFresh(health: Health, sources: readonly Source[]): DataFreshness {
  const syncs = sources.flatMap(({ connection }) =>
    connection.status === "ok" ? [connection.lastSyncAt] : [],
  );
  const origin = sources.length > 1 ? "Google Health và Google Calendar" : "Google Health";
  return {
    title: `Dữ liệu mới lúc ${syncTime(health, Math.min(...syncs))}`,
    note: [
      `Từ ${origin}.`,
      ...CALENDAR_NOTES[readSchedule(health).status],
      "Vòng gửi số qua app Google Health trên iPhone.",
    ].join(" "),
    needsSettings: false,
  };
}

function nextSteps(states: readonly ReturnType<typeof stateOf>[], isBehind: boolean): string[] {
  const steps: string[] = [];
  if (states[0] === "stale" && !isBehind) {
    steps.push("Mở app Google Health trên iPhone để vòng gửi số.");
  }
  if (states.includes("expired")) steps.push("Mở Cài đặt để liên kết lại.");
  else if (states.includes("never")) steps.push("Mở Cài đặt để liên kết.");
  return steps;
}

/** Google Health and the calendars that are on; having no calendar is a choice, not a problem. */
export function readDataFreshness(health: Health): DataFreshness {
  const { healthConnection, calendars } = health.snapshot;
  const active = calendars.filter(({ isOn }) => isOn);
  const sources: Source[] = [
    { name: "Google Health", connection: healthConnection },
    ...active.map(({ label, connection }) => ({ name: CALENDAR_NAMES[label], connection })),
  ];
  const states = sources.map((source) => stateOf(source, health.now.at));
  const newest = newestNight(health);
  const isBehind = healthConnection.status === "ok" && lacksLastNight(health, newest);
  if (states.every((state) => state === "fresh")) {
    return isBehind
      ? withoutLastNight(health, healthConnection.lastSyncAt)
      : allFresh(health, sources);
  }
  const lines = [
    ...sources.map((source) => describe(health, source)),
    ...CALENDAR_NOTES[readSchedule(health).status],
    ...(isBehind ? [`${nightText(newest)}.`, SEND_NIGHTS] : []),
    ...nextSteps(states, isBehind),
  ];
  return {
    title: states[0] === "never" ? "Chưa liên kết Google Health" : "Có nguồn cần xem lại",
    note: lines.join(" "),
    needsSettings: states.some((state) => state === "never" || state === "expired"),
  };
}
