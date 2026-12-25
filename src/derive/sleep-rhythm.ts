import { type LocalDate, type SleepBlock, localMinuteOfDay } from "tinh-toan";
import { type Health, datesEndingOn, median } from "#app/derive/health.ts";
import { stageTotals } from "#app/derive/sleep-cycles.ts";
import {
  MINIMUM_NIGHTS,
  NOON,
  type Usual,
  minuteOn,
  settledNights,
  sinceNoon,
  usualBedtimeMinute,
  usualStage,
} from "#app/derive/sleep-usual.ts";
import { clockOf, clockTime, duration, shortDate } from "#shared/format.ts";
import type { StageName } from "#shared/snapshot.ts";

const SHOWN_NIGHTS = 14;
const ON_TIME_MINUTES = 5;
const HEIGHT = 120;
const EDGE = 8;
const MOST_PER_MINUTE = 0.2;

export type RhythmStage = {
  readonly name: string;
  readonly time: string;
  readonly usual: string | null;
};

export type RhythmNight = {
  readonly date: LocalDate;
  readonly title: string;
  readonly text: string;
  readonly label: string;
  readonly top: number;
  readonly height: number;
  readonly stages: readonly RhythmStage[];
};

export type RhythmLine = { readonly top: number; readonly time: string };

export type Rhythm = {
  /** One slot per date, oldest first; null for a date without a night. */
  readonly nights: readonly (RhythmNight | null)[];
  readonly newest: LocalDate;
  readonly lines: readonly RhythmLine[];
};

type Scale = (minute: number) => number;
type UsualTimes = { readonly bedtime: number; readonly wake: number };
type Context = {
  readonly health: Health;
  readonly usual: UsualTimes | null;
  readonly rem: Usual | null;
  readonly deep: Usual | null;
  readonly scale: Scale;
};

function usualTimes(health: Health): UsualTimes | null {
  const bedtime = usualBedtimeMinute(health);
  const wakes = settledNights(health).map(({ end }) => localMinuteOfDay(end));
  const wake = wakes.length < MINIMUM_NIGHTS ? null : median(wakes);
  return bedtime === null || wake === null ? null : { bedtime, wake };
}

const spanOf = ({ date, start, end }: SleepBlock) => [minuteOn(date, start), minuteOn(date, end)];

/** Five minutes to a pixel, or tighter when the nights would not fit. */
function toScale(nights: readonly SleepBlock[], usual: UsualTimes | null): Scale {
  const minutes = nights.flatMap(spanOf);
  if (usual) minutes.push(usual.bedtime - NOON, usual.wake);
  const first = Math.min(...minutes);
  const span = Math.max(1, Math.max(...minutes) - first);
  const perMinute = Math.min(MOST_PER_MINUTE, (HEIGHT - EDGE * 2) / span);
  const top = (HEIGHT - span * perMinute) / 2;
  return (minute) => Math.round(top + (minute - first) * perMinute);
}

function timing({ start }: SleepBlock, usual: UsualTimes | null): string {
  if (!usual) return `ngủ từ ${clockTime(start)}`;
  const minutes = Math.round(sinceNoon(start) - usual.bedtime);
  if (Math.abs(minutes) < ON_TIME_MINUTES) return "ngủ đúng giờ quen";
  return `ngủ ${minutes > 0 ? "muộn" : "sớm"} ${duration(Math.abs(minutes))}`;
}

function toStages(context: Context, date: LocalDate): RhythmStage[] {
  const detail = context.health.snapshot.nightDetails.find((other) => other.date === date);
  const totals = stageTotals(detail);
  const read = (name: string, id: StageName, usual: Usual | null): RhythmStage => ({
    name,
    time: totals ? duration(totals[id]) : "Chưa có",
    usual: usual && `thường ${duration(usual.middle)}`,
  });
  return [read("Ngủ mơ (REM)", "rem", context.rem), read("Ngủ sâu", "deep", context.deep)];
}

function toNight(context: Context, night: SleepBlock): RhythmNight {
  const { health, usual, scale } = context;
  const { date, start, end, minutesAsleep, provisional } = night;
  const isLast = date === health.today;
  const day = isLast ? "Đêm qua" : `Sáng ${shortDate(date)}`;
  const slept = minutesAsleep === null ? "chưa rõ ngủ bao lâu" : `ngủ ${duration(minutesAsleep)}`;
  const [from = 0, to = 0] = spanOf(night);
  return {
    date,
    title: `${day}${isLast ? "" : ","} ${timing(night, usual)}`,
    text: `${clockTime(start)} đến ${clockTime(end)}, ${slept}${provisional ? ", Google còn đang tính" : ""}.`,
    label: `${day}, ${slept}`,
    top: scale(from),
    height: Math.max(4, scale(to) - scale(from)),
    stages: toStages(context, date),
  };
}

/** Null until there is at least one night to draw. */
export function readRhythm(health: Health): Rhythm | null {
  const dates = datesEndingOn(health.today, SHOWN_NIGHTS);
  const shown = dates.map((date) => health.nightOn(date) ?? null);
  const nights = shown.filter((night) => night !== null);
  const newest = nights.at(-1);
  if (!newest) return null;
  const usual = usualTimes(health);
  const scale = toScale(nights, usual);
  const context = {
    health,
    usual,
    scale,
    rem: usualStage(health, "rem"),
    deep: usualStage(health, "deep"),
  };
  return {
    nights: shown.map((night) => night && toNight(context, night)),
    newest: newest.date,
    lines: usual
      ? [
          { top: scale(usual.bedtime - NOON), time: clockOf(usual.bedtime + NOON) },
          { top: scale(usual.wake), time: clockOf(usual.wake) },
        ]
      : [],
  };
}
