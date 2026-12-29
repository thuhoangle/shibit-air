import {
  type DailyValue,
  type LocalDate,
  MEASURES,
  type Measure,
  type Stamp,
  localDate,
  localMinuteOfDay,
  stitchNights,
  usualRange,
} from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { createZone } from "tinh-toan/zone.ts";
import { createSample } from "#shared/sample.ts";
import type { Config } from "#worker/config.ts";
import { type StoredHealth, readHealth } from "#worker/days.ts";

export const CHAT_DAYS = { min: 1, max: 31, usual: 7 } as const;

export type HealthQuery = {
  readonly userId: string;
  readonly now: number;
  readonly timeZone: string;
};

type Source = {
  readonly health: Omit<StoredHealth, "oxygen"> & {
    readonly oxygen: readonly DailyValue[] | null;
  };
  readonly isMadeUp: boolean;
};

/** The sample stands still on its own day, so its numbers and Claude have to share that date. */
export function chatToday(config: Config, { now, timeZone }: HealthQuery): LocalDate {
  const sample = config.DATA_SOURCE === "sample" ? createSample() : null;
  const zone = createZone(sample?.timeZone ?? timeZone);
  return localDate(zone.stampAt(sample?.sampleNow ?? now));
}

/**
 * Only what the band measured. Calendars, the cycle and feelings are not read here, so they can
 * never reach Claude.
 */
async function readSource(config: Config, query: HealthQuery): Promise<Source> {
  if (config.DATA_SOURCE === "sample") return { health: createSample(), isMadeUp: true };
  return { health: await readHealth(config.DB, query.userId, query.now), isMadeUp: false };
}

const round = (value: number): number => Math.round(value * 10) / 10;

const pad = (part: number): string => String(part).padStart(2, "0");

function clockOf(stamp: Stamp): string {
  const minute = localMinuteOfDay(stamp);
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

function usualOf({ daily }: Source["health"], measure: Measure, today: LocalDate) {
  const range = usualRange(measure, daily[measure], today);
  return range.status === "ok" ? { low: round(range.low), high: round(range.high) } : null;
}

export async function readChatHealth(config: Config, query: HealthQuery, days: number) {
  const { health, isMadeUp } = await readSource(config, query);
  const today = chatToday(config, query);
  const from = addDays(today, 1 - days);
  const isAsked = ({ date }: { readonly date: LocalDate }) => date >= from && date <= today;
  const recent = (values: readonly DailyValue[]) =>
    Object.fromEntries(values.filter(isAsked).map(({ date, value }) => [date, round(value)]));
  const { nights, otherSleeps } = stitchNights(health.sleep);
  const details = new Map(health.nightDetails.map((detail) => [detail.date, detail]));
  return {
    isMadeUpSample: isMadeUp,
    today,
    from,
    nights: nights.filter(isAsked).map(({ date, start, end, minutesAsleep, provisional }) => ({
      wakeDate: date,
      fellAsleep: clockOf(start),
      wokeUp: clockOf(end),
      minutesAsleep,
      isStillBeingProcessed: provisional,
      stageMinutes: details.get(date)?.stageMinutes ?? null,
      longestAwakeMinutes: details.get(date)?.longestAwake?.minutes ?? null,
    })),
    naps: otherSleeps.filter(isAsked).map(({ date, start, end, minutesAsleep }) => ({
      date,
      start: clockOf(start),
      end: clockOf(end),
      minutesAsleep,
    })),
    byDate: {
      ...Object.fromEntries(MEASURES.map((measure) => [measure, recent(health.daily[measure])])),
      oxygenPercent: recent(health.oxygen ?? []),
      steps: recent(health.steps),
    },
    usualRanges: Object.fromEntries(
      MEASURES.map((measure) => [measure, usualOf(health, measure, today)]),
    ),
  };
}
