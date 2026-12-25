import { type BedtimePlan, planBedtime } from "tinh-toan";
import type { Health } from "#app/derive/health.ts";
import { readSchedule } from "#app/derive/schedule.ts";

/** Tonight's sleep and wake times. Without a calendar it falls back to the usual wake time. */
export function planTonight(health: Health): BedtimePlan {
  const { snapshot, now } = health;
  const { targetMinutes, preparationMinutes, normalWakeMinute } = snapshot.settings;
  return planBedtime(
    {
      now: now.at,
      timeZone: snapshot.timeZone,
      eventStarts: readSchedule(health).busy.map(({ start }) => start),
    },
    { targetMinutes, preparationMinutes, normalWakeMinute },
  );
}
