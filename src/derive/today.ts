import type { Comparison, Position } from "tinh-toan";
import { outdatedSince } from "#app/derive/connection.ts";
import { type Health, lastSleep } from "#app/derive/health.ts";
import { readLearning, sleptLittle } from "#app/derive/learning.ts";
import { type MissingNight, missingSentence, readMissingNight } from "#app/derive/missing-night.ts";
import type { Pill, Sentence, SentencePart } from "#app/derive/sentence.ts";
import { balanceWords } from "#app/derive/sleep-words.ts";
import { eventDay, lateWords, planTonight, wakeGap } from "#app/derive/tonight.ts";
import { compareVital, signalOn } from "#app/derive/vitals.ts";
import { clockTime, duration, wholeNumber } from "#shared/format.ts";

export const STEP_GOAL = 8000;

export function greeting(minuteOfDay: number): string {
  if (minuteOfDay < 4 * 60 || minuteOfDay >= 18 * 60) return "Chào buổi tối";
  if (minuteOfDay < 11 * 60) return "Chào buổi sáng";
  return minuteOfDay < 13 * 60 ? "Chào buổi trưa" : "Chào buổi chiều";
}

const sleepPill = (minutes: number): Pill => ({
  pill: duration(minutes),
  tone: "sleep",
  icon: "sleep",
  to: "/giac-ngu",
});

function sleepParts(health: Health): SentencePart[] {
  const sleep = lastSleep(health);
  const missing = readMissingNight(health);
  if (missing) return [...missingSentence(health, missing, "sleep")];
  if (sleep.status === "missing" || sleep.status === "no-minutes") {
    return ["Vòng có ghi giấc đêm qua, nhưng chưa rõ bạn ngủ bao lâu."];
  }
  const lead = sleep.status === "provisional" ? "Đêm qua bạn ngủ chừng " : "Đêm qua bạn ngủ ";
  return [lead, sleepPill(sleep.minutes), balanceWords(sleep)];
}

const POSITION_WORDS: Record<Position, string> = {
  above: " hơi cao",
  below: " hơi thấp",
  within: " như mọi khi",
};

type Reading = { readonly name: string; readonly pill: Pill; readonly position: Position | null };

function toReading(
  name: string,
  comparison: Comparison,
  pill: Omit<Pill, "pill">,
  value: number | null,
) {
  if (value === null) return [];
  const position = comparison.status === "ok" ? comparison.position : null;
  return [{ name, pill: { ...pill, pill: String(Math.round(value)) }, position }];
}

function heartReadings(health: Health): Reading[] {
  const { daily } = health.snapshot;
  const today = (values: typeof daily.hrv) =>
    values.find(({ date }) => date === health.today)?.value ?? null;
  const resting = compareVital(health, "restingHeartRate");
  const hrv = compareVital(health, "hrv");
  return [
    ...toReading(
      "Tim",
      resting,
      { tone: "heart", icon: "heart", to: "/xu-huong", search: "?chi-so=tim-nghi" },
      today(daily.restingHeartRate),
    ),
    ...toReading(
      "HRV",
      hrv,
      { tone: "hrv", icon: "hrv", to: "/xu-huong", search: "?chi-so=hrv" },
      today(daily.hrv),
    ),
  ];
}

function heartParts(readings: readonly Reading[]): SentencePart[] {
  const [first, second] = readings;
  if (!first) return [];
  const word = ({ position }: Reading) => (position ? POSITION_WORDS[position] : "");
  if (!second) return [` ${first.name} `, first.pill, word(first)];
  const isSame = first.position === second.position;
  return [
    ` ${first.name} `,
    first.pill,
    isSame ? ` và ${second.name} ` : `${word(first)}, ${second.name} `,
    second.pill,
    word(second),
  ];
}

function cycleParts(cycleDay: number, readings: readonly Reading[]): SentencePart[] {
  const pill: Pill = { pill: `ngày ${cycleDay}`, tone: "cycle", icon: "cycle", to: "/chu-ky" };
  const isUnusual = readings.some(({ position }) => position === "above" || position === "below");
  const lead = readings.length > 0 ? (isUnusual ? ", lại đang " : ". Đang ") : " Đang ";
  return [lead, pill, " của chu kỳ"];
}

/** Last night in one sentence. `cycleDay` is null when it is unknown or switched off. */
export function nightSentence(health: Health, cycleDay: number | null): Sentence {
  const readings = heartReadings(health);
  const isEarly = !health.nightOn(health.today) || readLearning(health);
  const rest = [
    ...heartParts(readings),
    ...(cycleDay === null || isEarly ? [] : cycleParts(cycleDay, readings)),
  ];
  return [...sleepParts(health), ...rest, ...(rest.length > 0 ? ["."] : [])];
}

const stepsToday = ({ snapshot, today }: Health): number | undefined =>
  snapshot.steps.find(({ date }) => date === today)?.value;

const stepsLeft = (steps: number): Pill => ({
  pill: `${wholeNumber(STEP_GOAL - steps)} bước`,
  tone: "move",
  to: "/van-dong",
});

function stepParts(health: Health): SentencePart[] {
  const steps = stepsToday(health);
  if (steps === undefined) return ["."];
  if (steps >= STEP_GOAL) return [", bước chân đã đủ."];
  const since = outdatedSince(health);
  return [since ? `, tới ${since} còn ` : ", thêm ", stepsLeft(steps), " là đủ."];
}

/** The steps when nothing can be said about how hard to go today. */
function stepsAlone(health: Health, missing: MissingNight | null): SentencePart[] {
  const steps = stepsToday(health);
  // The band still holds steps it has not sent, so the count would be too low.
  if (steps === undefined || missing?.status === "not-synced") return [];
  if (steps >= STEP_GOAL) return [{ strong: "Bước chân đã đủ." }];
  const since = outdatedSince(health);
  return [{ strong: since ? `Tới ${since} còn ` : "Thêm " }, stepsLeft(steps), " là đủ."];
}

const GAP_WORDS = {
  "not-connected": "chưa đọc lịch nào",
  "all-off": "chưa đọc lịch nào",
  unreadable: "chưa đọc được lịch",
  "partly-unreadable": "chưa đọc được hết lịch",
} as const;

function tonightParts(health: Health): SentencePart[] {
  const plan = planTonight(health);
  if (plan.bedtimePassed) {
    const { lead, time } = lateWords(plan);
    return [` ${lead} `, { strong: time }, "."];
  }
  const before = { strong: `ngủ trước ${clockTime(plan.bedtime)}` };
  if (plan.wakeSetBy === "event" && plan.firstEvent) {
    const day = eventDay(health, plan.firstEvent);
    return [" Tối ", before, ` vì ${day} ${clockTime(plan.firstEvent)} có lịch.`];
  }
  const gap = wakeGap(health, plan);
  if (gap) {
    return [
      " Tối ",
      before,
      " theo giờ dậy quen, vì app ",
      { link: GAP_WORDS[gap], to: "/cai-dat" },
      ".",
    ];
  }
  return [" Tối ", before, ` để dậy ${clockTime(plan.wake)}.`];
}

/** Opens the sentence instead of following the steps. */
function tonightAlone(health: Health): SentencePart[] {
  const [lead, ...others] = tonightParts(health);
  if (typeof lead !== "string") return others;
  return [lead.trimStart().replace(/^Tối /, "Tối nay "), ...others];
}

export function adviceSentence(health: Health): Sentence {
  const missing = readMissingNight(health);
  if (missing || readLearning(health)) {
    const steps = stepsAlone(health, missing);
    return steps.length > 0 ? [...steps, ...tonightParts(health)] : tonightAlone(health);
  }
  const isUnusual = signalOn(health, health.today).status === "different-from-usual";
  const strong =
    isUnusual || sleptLittle(health) ? "Hôm nay đi nhẹ thôi" : "Hôm nay cứ như mọi ngày";
  return [{ strong }, ...stepParts(health), ...tonightParts(health)];
}
