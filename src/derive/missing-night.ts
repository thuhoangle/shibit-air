import { type NightWear, localDate, localMinuteOfDay, readNightWear } from "tinh-toan";
import { MINUTE_MS, addDays } from "tinh-toan/time.ts";
import type { Health } from "#app/derive/health.ts";
import type { PillTone, Sentence } from "#app/derive/sentence.ts";
import type { TextCard } from "#app/derive/sleep-cards.ts";
import { NOON, usualBedtimeMinute } from "#app/derive/sleep-usual.ts";
import { clockTime, shortDate } from "#shared/format.ts";

export type MissingNight =
  | NightWear
  /** Too early to judge, not read since the night, or asleep at other hours than the wake time. */
  | { readonly status: "unknown" }
  | { readonly status: "no-nights-yet" };

/** The night as this person usually has it, ending this morning. */
function usualNight(health: Health) {
  const { today, zone, snapshot } = health;
  const { normalWakeMinute, targetMinutes } = snapshot.settings;
  const end = zone.instantOf(today, normalWakeMinute);
  const usual = usualBedtimeMinute(health);
  const start =
    usual === null
      ? end - targetMinutes * MINUTE_MS
      : zone.instantOf(addDays(today, -1), usual + NOON);
  return { start, end };
}

function canJudge({ snapshot }: Health, { start, end }: ReturnType<typeof usualNight>): boolean {
  const { healthConnection } = snapshot;
  if (healthConnection.status === "never-connected" || start >= end) return false;
  return healthConnection.lastSyncAt !== null && healthConnection.lastSyncAt >= end;
}

/** Null when last night has a sleep. */
export function readMissingNight(health: Health): MissingNight | null {
  const { nights, nightOn, today, now, snapshot } = health;
  const { bandWear, bandSyncAt } = snapshot;
  if (nightOn(today)) return null;
  if (nights.length === 0) return { status: "no-nights-yet" };
  const night = usualNight(health);
  const isAwake = localMinuteOfDay(now) >= snapshot.settings.normalWakeMinute;
  if (!isAwake || !canJudge(health, night) || !bandWear) return { status: "unknown" };
  return readNightWear({ night, bandSyncAt, ...bandWear });
}

/** `7:10`, `22:40 hôm qua` or `22:40 ngày 22/12`. */
function whenWords({ zone, today }: Health, at: number): string {
  const stamp = zone.stampAt(at);
  const date = localDate(stamp);
  if (date === today) return clockTime(stamp);
  const day = date === addDays(today, -1) ? "hôm qua" : `ngày ${shortDate(date)}`;
  return `${clockTime(stamp)} ${day}`;
}

function gapWords({ zone }: Health, from: number | null, to: number | null): string {
  const words = [
    from !== null && `từ ${clockTime(zone.stampAt(from))}`,
    to !== null && `đến ${clockTime(zone.stampAt(to))}`,
  ].filter(Boolean);
  return [", vì vòng không đo", ...words].join(" ");
}

export function missingSentence(health: Health, night: MissingNight, tone: PillTone): Sentence {
  switch (night.status) {
    case "no-nights-yet":
      return ["Chưa có đêm nào để xem."];
    case "unknown":
      return ["Chưa có số của đêm qua."];
    case "worn":
      return ["Vòng có đo đêm qua, nhưng Google chưa có giấc ngủ."];
    case "not-recorded":
      return [
        "Đêm qua ",
        { pill: "không có số", tone },
        `${gapWords(health, night.from, night.to)}.`,
      ];
    case "not-synced": {
      if (night.since === null) return ["Hơn một ngày nay chưa có số nào từ vòng."];
      const since = { pill: whenWords(health, night.since), tone };
      return health.snapshot.bandSyncAt === null
        ? ["Chưa có số nào từ vòng, kể từ ", since, "."]
        : ["Vòng chưa đồng bộ, lần cuối là ", since, "."];
    }
  }
}

/** What can be done about it, or null when there is nothing to do. */
export function syncCard({ status }: MissingNight): TextCard | null {
  if (status === "worn") {
    return {
      title: "Chờ giấc ngủ từ Google",
      note: "Mở Google Health xem đêm qua đã có chưa. App lấy số mỗi giờ một lần.",
    };
  }
  if (status !== "not-synced") return null;
  return {
    title: "Đồng bộ vòng",
    note: "Mở Google Health, để điện thoại gần vòng. App lấy số mỗi giờ một lần. Nếu đêm qua không đeo vòng thì sẽ không có số.",
  };
}

export function lostNightCard({ status }: MissingNight): TextCard | null {
  if (status !== "not-recorded") return null;
  return {
    title: "Đêm này không lấy lại được",
    note: "App để trống chứ không tính là 0, và cũng không tính vào cán cân ngủ.",
  };
}

const VITALS_NEXT: Partial<Record<MissingNight["status"], string>> = {
  "not-recorded": "Đêm nay đeo vòng, sáng mai có lại.",
  "no-nights-yet": "Đêm nay đeo vòng, sáng mai có.",
};

export function missingVitalsCard({ status }: MissingNight): TextCard {
  const next = VITALS_NEXT[status] ?? "Có số đêm qua thì app hiện ngay.";
  return { title: "Chưa có tim nghỉ và HRV", note: `Hai số này cần đo lúc ngủ. ${next}` };
}
