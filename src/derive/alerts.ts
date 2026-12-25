import type { EarlySignal, LocalDate, Measure, Observation } from "tinh-toan";
import { BALANCE_DEFAULTS, localDate, localMinuteOfDay } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import type { Health } from "#app/derive/health.ts";
import { followsLateWorkout } from "#app/derive/late-nights.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import { planTonight } from "#app/derive/tonight.ts";
import { compareVital, printVital, signalOn } from "#app/derive/vitals.ts";
import { clockTime, duration, shortDate } from "#shared/format.ts";
import { ALERT_RULES, type AlertRule } from "#shared/settings.ts";

const OWED_LIMIT_MINUTES = 300;
const BEDTIME_LEAD_MINUTES = 90;
const LOOK_BACK_DAYS = 30;
const MINUTE_MS = 60_000;

export type Alert = {
  readonly rule: AlertRule;
  /** The day a dismissal is saved under. After midnight the bedtime alert keeps yesterday's. */
  readonly date: LocalDate;
  readonly title: string;
  readonly why: string;
  readonly act: string;
};

type AlertText = Omit<Alert, "rule" | "date"> & { readonly date?: LocalDate };

type MeasureText = {
  readonly inTitle: string;
  readonly name: string;
  readonly unit: string;
};

const MEASURE_TEXT: Record<Measure, MeasureText> = {
  restingHeartRate: { inTitle: "tim nghỉ", name: "Tim", unit: "" },
  hrv: { inTitle: "HRV", name: "HRV", unit: "" },
  breathingRate: { inTitle: "nhịp thở", name: "Nhịp thở", unit: "" },
  sleepTemperature: { inTitle: "nhiệt độ da", name: "Nhiệt độ da", unit: "°C" },
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function describe(observation: Observation): string {
  const { name, unit } = MEASURE_TEXT[observation.measure];
  const { value, band } = printVital(observation.measure, observation);
  return `${name} ${value}${unit}, thường ${band}${unit}.`;
}

const areTogether = (signal: EarlySignal) =>
  signal.status === "different-from-usual" && signal.severalTogether;

/** The latest earlier day when the same measures were outside in the same direction. */
function previousSameSignal(health: Health, current: EarlySignal): LocalDate | null {
  for (let daysBack = 1; daysBack <= LOOK_BACK_DAYS; daysBack += 1) {
    const date = addDays(health.today, -daysBack);
    const earlier = signalOn(health, date);
    const isSame = current.outside.every(({ measure, position }) =>
      earlier.outside.some((other) => other.measure === measure && other.position === position),
    );
    if (areTogether(earlier) && isSame) return date;
  }
  return null;
}

function severalMeasures(health: Health): AlertText | null {
  const signal = signalOn(health, health.today);
  if (!areTogether(signal)) return null;
  const names = signal.outside.map(
    ({ measure, position }) =>
      `${MEASURE_TEXT[measure].inTitle} ${position === "above" ? "cao" : "thấp"}`,
  );
  const previous = previousSameSignal(health, signal);
  const isAfterWorkout =
    previous !== null && [health.today, previous].every((date) => followsLateWorkout(health, date));
  const history = previous
    ? [`Lần trước là ${shortDate(previous)}${isAfterWorkout ? ", cũng sau buổi tập tối" : ""}.`]
    : [];
  return {
    title: capitalize(names.join(", ")),
    why: [...signal.outside.map(describe), ...history].join(" "),
    act: "Hôm nay đi nhẹ",
  };
}

type SettledBalance = ReturnType<typeof settledBalance>;

/** Sleep owed over the nights Google has finished; a provisional length may still change. */
function settledBalance({ balance, today }: Health) {
  const nights = balance.days.filter(({ provisional }) => !provisional);
  const provisional = balance.days.filter((day) => day.provisional);
  return {
    owedMinutes: nights.reduce(
      (sum, { shortfallMinutes, surplusMinutes }) => sum + shortfallMinutes - surplusMinutes,
      0,
    ),
    nights: nights.length,
    provisionalNights: provisional.length,
    isLastNightProvisional: provisional.some(({ date }) => date === today),
    missingNights: balance.missingDates.length,
  };
}

function leftOutText({ provisionalNights, isLastNightProvisional }: SettledBalance): string {
  if (provisionalNights === 0) return "";
  const isOnlyLastNight = isLastNightProvisional && provisionalNights === 1;
  return ` Chưa gồm ${isOnlyLastNight ? "đêm qua" : `${provisionalNights} đêm`} vì còn tạm tính.`;
}

function sleepOwed(health: Health): AlertText | null {
  const settled = settledBalance(health);
  if (settled.nights < BALANCE_DEFAULTS.minimumNights) return null;
  if (settled.owedMinutes <= OWED_LIMIT_MINUTES) return null;
  const { bedtime, bedtimePassed } = planTonight(health);
  const target = duration(health.snapshot.settings.targetMinutes);
  const nights = `${settled.nights} đêm${settled.missingNights > 0 ? " có số" : ""}`;
  return {
    title: `Thiếu ngủ ${duration(settled.owedMinutes)}`,
    why: `Cộng lại trong ${nights}, so với mục tiêu ${target} mỗi đêm.${leftOutText(settled)}`,
    act: bedtimePassed ? "Ngủ ngay khi được" : `Ngủ trước ${clockTime(bedtime)}`,
  };
}

function lowHrv(health: Health): AlertText | null {
  const signal = signalOn(health, health.today);
  if (signal.status !== "different-from-usual") return null;
  const streak = signal.streaks.find(
    ({ measure, position }) => measure === "hrv" && position === "below",
  );
  const latest = streak?.days.at(-1);
  if (!streak || !latest) return null;
  const values = streak.days.map((day) => printVital("hrv", day).value);
  return {
    title: `HRV thấp ${streak.days.length} đêm liền`,
    why: `Lần lượt ${values.join(", ")} ms. Thường ${printVital("hrv", latest).band} ms.`,
    act: "Hôm nay nghỉ nhiều hơn",
  };
}

/**
 * The night in progress until its wake time. The shared plan moves on to tomorrow a few hours
 * before that and forgets events that have started, so in the morning it is asked as of midnight.
 */
function currentNight(health: Health) {
  const { now, today, zone, snapshot } = health;
  const isMorning = localMinuteOfDay(now) < snapshot.settings.normalWakeMinute;
  const midnight = zone.stampAt(zone.instantOf(today, 0));
  return planTonight(isMorning ? { ...health, now: midnight } : health);
}

function bedtimeSoon(health: Health): AlertText | null {
  const { now, today, nightOn, snapshot } = health;
  const { bedtime, wake } = currentNight(health);
  const wakeDate = localDate(wake);
  const hasSlept = wakeDate === today && nightOn(today) !== undefined;
  const opensAt = bedtime.at - BEDTIME_LEAD_MINUTES * MINUTE_MS;
  if (hasSlept || now.at < opensAt || now.at >= wake.at) return null;
  const date = addDays(wakeDate, -1);
  if (now.at < bedtime.at) {
    const target = duration(snapshot.settings.targetMinutes);
    return {
      date,
      title: "Sắp tới giờ ngủ",
      why: `Ngủ lúc ${clockTime(bedtime)} thì đủ ${target} trước khi dậy lúc ${clockTime(wake)}.`,
      act: `Ngủ trước ${clockTime(bedtime)}`,
    };
  }
  const left = Math.floor((wake.at - now.at) / MINUTE_MS);
  return {
    date,
    title: "Đã qua giờ ngủ",
    why: `Ngủ ngay thì được ${duration(left)} trước khi dậy lúc ${clockTime(wake)}.`,
    act: "Đi ngủ thôi",
  };
}

const JUDGES: Record<AlertRule, (health: Health) => AlertText | null> = {
  "several-measures": severalMeasures,
  "sleep-owed": sleepOwed,
  "low-hrv": lowHrv,
  bedtime: bedtimeSoon,
};

function firedAlerts(health: Health): Alert[] {
  const { snapshot, today } = health;
  return ALERT_RULES.filter((rule) => snapshot.settings.alerts[rule]).flatMap((rule) => {
    const text = JUDGES[rule](health);
    return text ? [{ date: today, ...text, rule }] : [];
  });
}

function isDismissed({ snapshot }: Health, alert: Alert): boolean {
  return snapshot.dismissedAlerts.some(
    ({ date, rule }) => date === alert.date && rule === alert.rule,
  );
}

/** Alerts that are on, true right now and not dismissed yet. */
export function readAlerts(health: Health): Alert[] {
  return firedAlerts(health).filter((alert) => !isDismissed(health, alert));
}

function hrvGap(health: Health): string | null {
  const comparison = compareVital(health, "hrv");
  if (comparison.status === "ok") return null;
  if (comparison.status === "no-value") return "Đêm qua chưa có số tim để so với mức quen.";
  return `Cần thêm ${comparison.need - comparison.have} đêm có số tim để biết mức quen.`;
}

function vitalsGap(health: Health): string | null {
  if (signalOn(health, health.today).status !== "not-enough-data") return null;
  return hrvGap(health) ?? "Đêm qua thiếu vài chỉ số nên chưa so được với mức quen.";
}

function balanceGap(health: Health): string | null {
  const settled = settledBalance(health);
  const needed = BALANCE_DEFAULTS.minimumNights - settled.nights;
  if (needed > 0) return `Cần thêm ${needed} đêm có giờ ngủ để tính thiếu bao nhiêu.`;
  const isOwing = sleepOwed(health) !== null;
  const recorded = settled.nights + settled.provisionalNights;
  if (!isOwing && settled.missingNights > recorded) {
    const period = recorded + settled.missingNights;
    return `Mới có ${recorded} trên ${period} đêm có giờ ngủ, nên chưa rõ bạn thiếu ngủ bao nhiêu.`;
  }
  if (health.balance.todayPending) {
    return "Chưa biết đêm qua bạn ngủ bao lâu nên chưa gồm vào phần thiếu ngủ.";
  }
  return !isOwing && settled.isLastNightProvisional
    ? "Đêm qua còn tạm tính nên chưa gồm vào phần thiếu ngủ."
    : null;
}

const GAPS: Record<AlertRule, (health: Health) => string | null> = {
  "several-measures": vitalsGap,
  "sleep-owed": balanceGap,
  "low-hrv": hrvGap,
  bedtime: () => null,
};

function gapsOf(health: Health): string[] {
  const { alerts } = health.snapshot.settings;
  const gaps = ALERT_RULES.filter((rule) => alerts[rule]).map((rule) => GAPS[rule](health));
  return [...new Set(gaps.filter((gap) => gap !== null))];
}

type Findings = Pick<AlertsView, "alerts" | "gaps" | "dismissedDates">;

function quietSentence({ snapshot }: Health, { gaps, dismissedDates }: Findings): Sentence {
  const { alerts } = snapshot.settings;
  if (!Object.values(alerts).includes(true)) {
    return ["Bạn đang ", { pill: "tắt hết", tone: "screen" }, " cảnh báo."];
  }
  if (gaps.length > 0) {
    return [{ pill: "Chưa đủ số", tone: "screen" }, " để biết hôm nay có gì khác thường."];
  }
  if (dismissedDates.length > 0) {
    return ["Bạn đã ", { pill: "xem hết", tone: "screen" }, " cảnh báo hôm nay."];
  }
  if (!ALERT_RULES.every((rule) => rule === "bedtime" || alerts[rule])) {
    return [{ pill: "Không có", tone: "screen" }, " cảnh báo nào trong các mục đang bật."];
  }
  return ["Mọi thứ ", { pill: "ổn", tone: "screen" }, " rồi, không còn gì cần để ý."];
}

function alertsSentence(health: Health, findings: Findings): Sentence {
  const { alerts } = findings;
  if (alerts.length === 0) return quietSentence(health, findings);
  const isUnusual = alerts.every(({ rule }) => rule !== "bedtime");
  return [
    "Hôm nay có ",
    { pill: `${alerts.length} điều`, tone: "screen" },
    isUnusual ? " khác thường nên để ý." : " nên để ý.",
  ];
}

export type AlertsView = {
  readonly sentence: Sentence;
  readonly alerts: readonly Alert[];
  /** What is missing before some rules can be judged. */
  readonly gaps: readonly string[];
  /** Days to restore so that every dismissed alert that still holds comes back. */
  readonly dismissedDates: readonly LocalDate[];
};

export function readAlertsView(health: Health): AlertsView {
  const fired = firedAlerts(health);
  const alerts = fired.filter((alert) => !isDismissed(health, alert));
  const dismissed = fired.filter((alert) => isDismissed(health, alert));
  const findings = {
    alerts,
    gaps: gapsOf(health),
    dismissedDates: [...new Set(dismissed.map(({ date }) => date))],
  };
  return { sentence: alertsSentence(health, findings), ...findings };
}

const RULE_TEXT: Record<AlertRule, { readonly name: string; readonly when: string }> = {
  "several-measures": { name: "Cơ thể khác thường", when: "Khi từ 2 chỉ số ra ngoài mức quen" },
  "sleep-owed": { name: "Thiếu ngủ nhiều", when: "Khi thiếu hơn 5 giờ trong 14 đêm" },
  "low-hrv": { name: "HRV thấp nhiều đêm", when: "Khi dưới mức quen 3 đêm liền" },
  bedtime: { name: "Giờ ngủ tối nay", when: "Từ 90 phút trước giờ nên ngủ" },
};

export const ALERT_SWITCHES = ALERT_RULES.map((rule) => ({ rule, ...RULE_TEXT[rule] }));
