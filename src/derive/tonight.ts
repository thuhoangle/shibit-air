import {
  BEDTIME_DEFAULTS,
  type BedtimePlan,
  type Stamp,
  localDate,
  localMinuteOfDay,
  planBedtime,
} from "tinh-toan";
import type { Health } from "#app/derive/health.ts";
import { readSchedule, scheduleGap, unreadFrom } from "#app/derive/schedule.ts";
import { clockTime, duration } from "#shared/format.ts";

/** Before dawn a recorded sleep may be only the first part of the night. */
function hasSlept({ now, today, nightOn }: Health): boolean {
  const night = nightOn(today);
  const isPastDawn = localMinuteOfDay(now) >= BEDTIME_DEFAULTS.dawnMinute;
  return isPastDawn && night !== undefined && night.end.at <= now.at;
}

/**
 * Tonight's sleep and wake times. Without a calendar it falls back to the usual wake time.
 * Once the night in progress has been slept, tonight is the next one.
 */
export function planTonight(health: Health): BedtimePlan {
  const { snapshot, now } = health;
  const { targetMinutes, preparationMinutes, normalWakeMinute } = snapshot.settings;
  return planBedtime(
    {
      now: now.at,
      timeZone: snapshot.timeZone,
      eventStarts: readSchedule(health).busy.map(({ start }) => start),
    },
    {
      targetMinutes,
      preparationMinutes,
      normalWakeMinute,
      ...(hasSlept(health) && { newDayLeadMinutes: normalWakeMinute }),
    },
  );
}

/** Why the usual wake time is a guess: some calendar may hold an event not known here. */
export function wakeGap(
  health: Health,
  { wake }: BedtimePlan,
): ReturnType<typeof scheduleGap> | "partly-unreadable" {
  const schedule = readSchedule(health);
  const wakeDate = localDate(wake);
  const isNeverRead = schedule.problems.some((source) => unreadFrom(source, health) === null);
  const gap = scheduleGap(schedule, wakeDate) ?? (isNeverRead ? "unreadable" : null);
  if (gap !== "unreadable") return gap;
  const isPartlyRead = health.snapshot.calendars.some((source) => {
    const limit = source.isOn ? unreadFrom(source, health) : null;
    return limit !== null && wakeDate < limit;
  });
  return isPartlyRead ? "partly-unreadable" : "unreadable";
}

export const eventDay = ({ today }: Health, event: Stamp): "hôm nay" | "mai" =>
  localDate(event) === today ? "hôm nay" : "mai";

/** What to say once bedtime has gone by; there may be no time left to sleep. */
export function lateWords({ possibleMinutes, wake }: BedtimePlan): {
  readonly lead: string;
  readonly time: string;
} {
  return possibleMinutes > 0
    ? { lead: "Ngủ ngay thì còn được", time: duration(possibleMinutes) }
    : { lead: "Đã tới giờ dậy", time: clockTime(wake) };
}
