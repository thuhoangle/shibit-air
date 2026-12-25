import type { Comparison, Position } from "tinh-toan";
import { type Health, lastSleep, sleptLittle } from "#app/derive/health.ts";
import type { Pill, Sentence, SentencePart } from "#app/derive/sentence.ts";
import { planTonight } from "#app/derive/tonight.ts";
import { compareVital, signalOn } from "#app/derive/vitals.ts";
import { clockTime, compactDuration, spokenDuration, wholeNumber } from "#shared/format.ts";

export const STEP_GOAL = 8000;

export function greeting(minuteOfDay: number): string {
  if (minuteOfDay < 4 * 60 || minuteOfDay >= 18 * 60) return "Chào buổi tối";
  if (minuteOfDay < 11 * 60) return "Chào buổi sáng";
  return minuteOfDay < 13 * 60 ? "Chào buổi trưa" : "Chào buổi chiều";
}

const sleepPill = (minutes: number): Pill => ({
  pill: compactDuration(minutes),
  tone: "sleep",
  icon: "sleep",
  to: "/giac-ngu",
});

function sleepParts(health: Health): SentencePart[] {
  const sleep = lastSleep(health);
  if (sleep.status === "missing") return ["Chưa có số của đêm qua."];
  if (sleep.status === "ok") {
    const { minutes, differenceMinutes } = sleep;
    const by = spokenDuration(Math.abs(differenceMinutes));
    const verdict = differenceMinutes < 0 ? `thiếu ${by}` : `dư ${by}`;
    return [
      "Đêm qua bạn ngủ ",
      sleepPill(minutes),
      `, ${differenceMinutes === 0 ? "đủ giấc" : verdict}.`,
    ];
  }
  if (sleep.status === "provisional" && sleep.minutes !== null) {
    return ["Đêm qua bạn ngủ chừng ", sleepPill(sleep.minutes), ", Google còn đang tính."];
  }
  return ["Vòng có ghi giấc đêm qua, nhưng chưa rõ bạn ngủ bao lâu."];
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
      { tone: "heart", icon: "heart", to: "/xu-huong" },
      today(daily.restingHeartRate),
    ),
    ...toReading("HRV", hrv, { tone: "hrv", icon: "hrv", to: "/xu-huong" }, today(daily.hrv)),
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
  const rest = [
    ...heartParts(readings),
    ...(cycleDay === null ? [] : cycleParts(cycleDay, readings)),
  ];
  return [...sleepParts(health), ...rest, ...(rest.length > 0 ? ["."] : [])];
}

function stepParts({ snapshot, today }: Health): SentencePart[] {
  const steps = snapshot.steps.find(({ date }) => date === today)?.value;
  if (steps === undefined) return ["."];
  if (steps >= STEP_GOAL) return [", bước chân đã đủ."];
  const left: Pill = {
    pill: `${wholeNumber(STEP_GOAL - steps)} bước`,
    tone: "move",
    to: "/van-dong",
  };
  return [", thêm ", left, " là đủ."];
}

function tonightParts(health: Health): SentencePart[] {
  const plan = planTonight(health);
  if (plan.bedtimePassed) {
    return [" Ngủ ngay thì còn được ", { strong: spokenDuration(plan.possibleMinutes) }, "."];
  }
  const before = { strong: `ngủ trước ${clockTime(plan.bedtime)}` };
  if (plan.wakeSetBy === "event" && plan.firstEvent) {
    return [" Tối ", before, ` vì mai ${clockTime(plan.firstEvent)} có lịch.`];
  }
  return [" Tối ", before, ` để dậy ${clockTime(plan.wake)}.`];
}

export function adviceSentence(health: Health): Sentence {
  const isUnusual = signalOn(health, health.today).status === "different-from-usual";
  const strong =
    isUnusual || sleptLittle(health) ? "Hôm nay đi nhẹ thôi" : "Hôm nay cứ như mọi ngày";
  return [{ strong }, ...stepParts(health), ...tonightParts(health)];
}
