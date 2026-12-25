import type { BedtimePlan, DailyValue } from "tinh-toan";
import { MINUTE_MS } from "tinh-toan/time.ts";
import { BEFORE_PERIOD } from "#app/derive/cycle.ts";
import type { Health } from "#app/derive/health.ts";
import {
  MINIMUM_NIGHTS,
  NOON,
  type Usual,
  sinceNoon,
  usualBedtimeMinute,
  usualOf,
} from "#app/derive/sleep-usual.ts";
import { eventDay, lateWords, planTonight } from "#app/derive/tonight.ts";
import { clockOf, clockTime, oneDecimal, duration } from "#shared/format.ts";

/** Smallest distance from the middle to the edge of the usual band. */
const HALF_WIDTH = { oxygen: 1, breathing: 0.5, skin: 0.3 } as const;
/** Skin this far from its usual temperature is worth a word, in °C. */
const SKIN_NOTICEABLE = 0.2;

export type TextCard = { readonly title: string; readonly note: string };

/** The part of `readCycle` that this screen needs. */
export type CyclePhase = {
  readonly phase: string | null;
  readonly lateDays: number;
  readonly isFirstGuess: boolean;
};

export type BreathValue = {
  readonly name: string;
  readonly value: string;
  /** Null while there are too few nights to compare with. */
  readonly usual: string | null;
};

export type BreathCard = {
  readonly title: string;
  readonly note: string | null;
  readonly values: readonly BreathValue[];
  readonly cycle: string | null;
};

/** Empty once the usual bedtime has gone by, since it no longer helps tonight. */
function usualBedtimeNote(health: Health, { bedtime, wake, wakeSetBy }: BedtimePlan): string {
  const usual = usualBedtimeMinute(health);
  if (usual === null) {
    const enough = ` Ngủ giờ đó thì đủ ${duration(health.snapshot.settings.targetMinutes)}`;
    return wakeSetBy === "event" ? `${enough} và dậy lúc ${clockTime(wake)}.` : `${enough}.`;
  }
  const spare = Math.round(sinceNoon(bedtime) - usual);
  if (bedtime.at - spare * MINUTE_MS < health.now.at) return "";
  const words = spare > 0 ? `còn dư ${duration(spare)}` : `thiếu ${duration(-spare)}`;
  return ` Ngủ đúng giờ quen ${clockOf(usual + NOON)} thì ${spare === 0 ? "vừa đủ" : words}.`;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function readTonightCard(health: Health): TextCard {
  const plan = planTonight(health);
  const reason =
    plan.wakeSetBy === "event" && plan.firstEvent
      ? `${capitalize(eventDay(health, plan.firstEvent))} ${clockTime(plan.firstEvent)} có lịch.`
      : `Để dậy ${clockTime(plan.wake)}.`;
  if (plan.bedtimePassed) {
    const { lead, time } = lateWords(plan);
    return { title: `${lead} ${time}`, note: reason };
  }
  return {
    title: `Tối nay ngủ trước ${clockTime(plan.bedtime)}`,
    note: `${reason}${usualBedtimeNote(health, plan)}`,
  };
}

type Reading = { readonly value: number; readonly usual: Usual | null };

function readingOf(
  health: Health,
  values: readonly DailyValue[] | null,
  minimumHalfWidth: number,
): Reading | null {
  const value = values?.find(({ date }) => date === health.today)?.value;
  if (!values || value === undefined) return null;
  const settled = values.filter(({ date }) => health.nightOn(date)?.provisional !== true);
  return { value, usual: usualOf(settled, health.today, minimumHalfWidth) };
}

type Words = { readonly above: string; readonly below: string; readonly within: string };

function positionWords({ value, usual }: Reading, words: Words): string {
  if (!usual) return "";
  if (value > usual.high) return words.above;
  return value < usual.low ? words.below : words.within;
}

function skinWords({ value, usual }: Reading): string {
  if (!usual) return "";
  const difference = skinDifference(value, usual);
  if (difference >= SKIN_NOTICEABLE) return "da hơi ấm";
  return difference <= -SKIN_NOTICEABLE ? "da hơi mát" : "da như mọi khi";
}

/** Rounded the way it is shown, so the words never disagree with the number. */
const skinDifference = (value: number, usual: Usual): number =>
  Math.round((value - usual.middle) * 10) / 10;

function signed(value: number): string {
  if (value === 0) return "0";
  return `${value > 0 ? "+" : "−"}${oneDecimal(Math.abs(value))}`;
}

type Vitals = Readonly<Record<"oxygen" | "breathing" | "skin", Reading | null>>;

function breathTitle({ oxygen, breathing, skin }: Vitals): string {
  const oxygenWords =
    oxygen && positionWords(oxygen, { above: "", below: "oxy máu thấp hơn mọi khi", within: "" });
  const breathingWords =
    breathing &&
    positionWords(breathing, {
      above: "thở nhanh hơn mọi khi",
      below: "thở chậm hơn mọi khi",
      within: "hơi thở đều",
    });
  const title = [oxygenWords, breathingWords, skin && skinWords(skin)].filter(Boolean).join(", ");
  if (title) return capitalize(title);
  return skin?.usual ? "Hơi thở và da đêm qua" : "Hơi thở đêm qua";
}

const oxygenRange = ({ low, high }: Usual): string =>
  `${Math.ceil(low)}–${Math.min(100, Math.floor(high))}`;
const breathingRange = ({ low, high }: Usual): string => `${oneDecimal(low)}–${oneDecimal(high)}`;

function breathValues({ oxygen, breathing, skin }: Vitals): BreathValue[] {
  const values: BreathValue[] = [];
  if (oxygen) {
    const usual = oxygen.usual && oxygenRange(oxygen.usual);
    values.push({ name: "Oxy máu", value: `${Math.round(oxygen.value)}%`, usual });
  }
  if (breathing) {
    const usual = breathing.usual && breathingRange(breathing.usual);
    values.push({ name: "Nhịp thở", value: oneDecimal(breathing.value), usual });
  }
  if (skin?.usual) {
    const value = `${signed(skinDifference(skin.value, skin.usual))}°`;
    values.push({ name: "Da", value, usual: "so với nền" });
  }
  return values;
}

function breathNote({ oxygen, breathing, skin }: Vitals): string | null {
  if (skin && !skin.usual) return `Nhiệt độ da cần đủ ${MINIMUM_NIGHTS} ngày mới so được.`;
  const canCompare = [oxygen, breathing].every((reading) => !reading || reading.usual);
  return canCompare ? null : `Cần đủ ${MINIMUM_NIGHTS} ngày mới so được.`;
}

/** Null when last night has none of the three readings. */
export function readBreathCard(health: Health, cycle: CyclePhase | null): BreathCard | null {
  const { oxygen, daily } = health.snapshot;
  const vitals: Vitals = {
    oxygen: readingOf(health, oxygen, HALF_WIDTH.oxygen),
    breathing: readingOf(health, daily.breathingRate, HALF_WIDTH.breathing),
    skin: readingOf(health, daily.sleepTemperature, HALF_WIDTH.skin),
  };
  const values = breathValues(vitals);
  if (values.length === 0) return null;
  const isBeforePeriod =
    cycle?.phase === BEFORE_PERIOD && cycle.lateDays === 0 && !cycle.isFirstGuess;
  const isWarm = vitals.skin !== null && skinWords(vitals.skin) === "da hơi ấm";
  return {
    title: breathTitle(vitals),
    note: breathNote(vitals),
    values,
    cycle: isBeforePeriod && isWarm ? "Đang trước kỳ" : null,
  };
}
