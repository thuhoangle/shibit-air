import { type LocalDate, type Stamp, localDate, localMinuteOfDay } from "tinh-toan";
import { daysBetween } from "#app/derive/cycle.ts";
import type { Health } from "#app/derive/health.ts";
import type { Pill, Sentence } from "#app/derive/sentence.ts";
import { planTonight, wakeGap } from "#app/derive/tonight.ts";
import { clockOf, clockTime, duration } from "#shared/format.ts";
import { LIMITS, type Settings, clampSetting } from "#shared/settings.ts";

/** The arc runs from 20:00 to 12:00 the next day; minutes on it count from 20:00. */
const ARC_MINUTES = 960;
const MIDNIGHT = 240;
const CENTRE = { x: 171, y: 176 } as const;

export type SleepKey = keyof typeof LIMITS;

export type Night = {
  /** Minutes after 20:00; they may lie outside the arc. */
  readonly bed: number;
  readonly wake: number;
  /** Set only when an early event decides the wake time. */
  readonly event: number | null;
};

export type SleepView = {
  readonly night: Night;
  readonly sentence: Sentence;
  readonly wakeTime: string;
  readonly reason: string;
  readonly eventTime: string | null;
  readonly normalWake: string;
  /** A calm remark under the controls, when the plan needs one. */
  readonly remark: string | null;
};

const pill = (text: string): Pill => ({ pill: text, tone: "screen" });

export function arcShare(minute: number): number {
  return Math.max(0, Math.min(1, minute / ARC_MINUTES));
}

/** The minute on the arc closest to a point of the 342×206 drawing. */
export function arcMinuteAt(x: number, y: number): number {
  const across = x - CENTRE.x;
  const up = CENTRE.y - y;
  if (up <= 0) return across < 0 ? 0 : ARC_MINUTES;
  return (1 - Math.atan2(up, across) / Math.PI) * ARC_MINUTES;
}

function arcMinute(stamp: Stamp, wakeDate: LocalDate): number {
  return daysBetween(wakeDate, localDate(stamp)) * 1440 + localMinuteOfDay(stamp) + MIDNIGHT;
}

type Plan = ReturnType<typeof planTonight>;

function closingWords({ bedtimePassed, possibleMinutes, bedtime, wake }: Plan): Sentence {
  if (!bedtimePassed) return ["\nTối ngủ trước ", pill(clockTime(bedtime)), "."];
  if (possibleMinutes === 0) return ["\nĐã tới giờ dậy ", pill(clockTime(wake)), "."];
  return ["\nNgủ luôn được ", pill(duration(possibleMinutes)), "."];
}

function reasonFor(health: Health, plan: Plan): string {
  if (plan.wakeSetBy === "event" && plan.firstEvent)
    return `Lịch đầu ${clockTime(plan.firstEvent)}`;
  return wakeGap(health, plan) ? "Giờ dậy quen" : "Không có lịch sớm";
}

function remarkFor({ bedtimePassed, bedtime, beforeDawn }: Plan): string | null {
  if (bedtimePassed) return `Đã qua ${clockTime(bedtime)}, ngủ được thì ngủ nhé.`;
  return beforeDawn ? "Dậy trước 5:00, bạn xem lại lịch đầu nhé." : null;
}

export function sleepView(health: Health): SleepView {
  const plan = planTonight(health);
  const { targetMinutes, preparationMinutes, normalWakeMinute } = health.snapshot.settings;
  const wakeDate = localDate(plan.wake);
  const event = plan.wakeSetBy === "event" ? plan.firstEvent : null;
  return {
    night: {
      bed: arcMinute(plan.bedtime, wakeDate),
      wake: arcMinute(plan.wake, wakeDate),
      event: event && arcMinute(event, wakeDate),
    },
    sentence: [
      "Bạn muốn ngủ\n",
      pill(duration(targetMinutes)),
      " và có\n",
      pill(duration(preparationMinutes)),
      " chuẩn bị.",
      ...closingWords(plan),
    ],
    wakeTime: clockTime(plan.wake),
    reason: reasonFor(health, plan),
    eventTime: event && clockTime(event),
    normalWake: clockOf(normalWakeMinute),
    remark: remarkFor(plan),
  };
}

export type Grip = "bed" | "wake";

/** What a handle changes, fixed when it is picked up so its meaning cannot flip mid-drag. */
export type Drag = {
  readonly grip: Grip;
  readonly key: SleepKey;
  /** The setting when the handle was picked up. */
  readonly value: number;
  /** Arc minutes the handle may reach. */
  readonly from: number;
  readonly to: number;
  /** Value of the setting at arc minute zero, and whether it grows along the arc. */
  readonly base: number;
  readonly direction: 1 | -1;
};

export function startDrag(health: Health, grip: Grip): Drag {
  const { night } = sleepView(health);
  const { targetMinutes, normalWakeMinute, preparationMinutes } = health.snapshot.settings;
  if (grip === "bed") {
    const { min, max } = LIMITS.targetMinutes;
    // Not the wake time: a night when the clocks change is an hour shorter or longer than it looks.
    const base = night.bed + targetMinutes;
    const [from, to, value] = [base - max, base - min, targetMinutes];
    return { grip, key: "targetMinutes", value, from, to, base, direction: -1 };
  }
  if (night.event !== null) {
    const { min, max, step } = LIMITS.preparationMinutes;
    const usualWake = normalWakeMinute + MIDNIGHT;
    const least = Math.max(min, (Math.floor((night.event - usualWake) / step) + 1) * step);
    const [from, to] = [night.event - max, night.event - least];
    const [key, value] = ["preparationMinutes", preparationMinutes] as const;
    return { grip, key, value, from, to, base: night.event, direction: -1 };
  }
  const { min, max, step } = LIMITS.normalWakeMinute;
  const { firstEvent, wake } = planTonight(health);
  const eventWake = firstEvent
    ? arcMinute(firstEvent, localDate(wake)) - MIDNIGHT - preparationMinutes
    : max;
  const latest = Math.max(min, Math.min(max, Math.floor(eventWake / step) * step));
  const [from, to] = [min + MIDNIGHT, latest + MIDNIGHT];
  const [key, value] = ["normalWakeMinute", normalWakeMinute] as const;
  return { grip, key, value, from, to, base: -MIDNIGHT, direction: 1 };
}

type Dragged = {
  /** Where the finger holds the handle, within what the setting allows. */
  readonly minute: number;
  /** Where it comes to rest when let go. */
  readonly step: number;
  readonly change: Partial<Settings>;
};

export function dragTo(drag: Drag, minute: number): Dragged {
  const held = Math.max(drag.from, Math.min(drag.to, minute));
  const value = clampSetting(drag.key, drag.base + drag.direction * held);
  const step = drag.direction * (value - drag.base);
  return { minute: held, step, change: { [drag.key]: value } };
}

/** `0:30` for a minute of the arc, which may lie outside it. */
export function arcClock(minute: number): string {
  return clockOf(minute - MIDNIGHT);
}

/** The night to draw while a handle is held: the other times follow it. */
export function heldNight(night: Night, grip: Grip, minute: number): Night {
  return grip === "bed"
    ? { ...night, bed: minute }
    : { ...night, wake: minute, bed: night.bed + minute - night.wake };
}

export function stepped(settings: Settings, key: SleepKey, by: 1 | -1): Partial<Settings> {
  return { [key]: clampSetting(key, settings[key] + by * LIMITS[key].step) };
}
