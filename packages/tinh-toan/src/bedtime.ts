import {
  addDays,
  localDate,
  localMinuteOfDay,
  MINUTE_MS,
  minutesBetween,
  requireAtLeast,
} from "./time.ts";
import type { Stamp } from "./time.ts";
import { createZone } from "./zone.ts";

export type BedtimeInput = {
  readonly now: number;
  /** IANA name of the zone the user will wake up in, such as `Asia/Ho_Chi_Minh`. */
  readonly timeZone: string;
  /** Start instants of timed calendar events; leave all-day events out. */
  readonly eventStarts: readonly number[];
};

export type BedtimePlan = {
  readonly wake: Stamp;
  /** When to be asleep, not when to get into bed: time awake in bed is unknown. */
  readonly bedtime: Stamp;
  readonly firstEvent: Stamp | null;
  readonly wakeSetBy: "event" | "normal-wake-time";
  /** The wake time falls before dawn, so the app should let the user check it. */
  readonly beforeDawn: boolean;
  readonly bedtimePassed: boolean;
  /** Time left until waking, at most the target and never below zero. */
  readonly possibleMinutes: number;
};

export type BedtimeOptions = {
  readonly targetMinutes: number;
  readonly preparationMinutes: number;
  /** Minutes after local midnight. */
  readonly normalWakeMinute: number;
  /** Until this long before the normal wake time, "tonight" means the night in progress. */
  readonly newDayLeadMinutes: number;
  readonly dawnMinute: number;
};

export const BEDTIME_DEFAULTS: BedtimeOptions = {
  targetMinutes: 7 * 60 + 15,
  preparationMinutes: 30,
  normalWakeMinute: 10 * 60,
  newDayLeadMinutes: 3 * 60,
  dawnMinute: 5 * 60,
};

/** Works out when to wake and go to bed so the sleep target fits before the first event. */
export function planBedtime(
  { now, timeZone, eventStarts }: BedtimeInput,
  overrides: Partial<BedtimeOptions> = {},
): BedtimePlan {
  const options = { ...BEDTIME_DEFAULTS, ...overrides };
  requireAtLeast("targetMinutes", options.targetMinutes, 1);
  requireAtLeast("preparationMinutes", options.preparationMinutes, 0);
  requireAtLeast("normalWakeMinute", options.normalWakeMinute, 0);

  const zone = createZone(timeZone);
  const current = zone.stampAt(now);
  const today = localDate(current);
  const newDayMinute = options.normalWakeMinute - options.newDayLeadMinutes;
  const wakeDate = localMinuteOfDay(current) < newDayMinute ? today : addDays(today, 1);

  const eventsThatDay = eventStarts.filter(
    (at) => Number.isFinite(at) && at > now && localDate(zone.stampAt(at)) === wakeDate,
  );
  const eventAt = eventsThatDay.length > 0 ? Math.min(...eventsThatDay) : null;
  const normalWakeAt = zone.instantOf(wakeDate, options.normalWakeMinute);
  const eventWakeAt =
    eventAt === null ? Number.POSITIVE_INFINITY : eventAt - options.preparationMinutes * MINUTE_MS;

  // Subtracting real minutes keeps the target whole on nights when the clocks change.
  const wake = zone.stampAt(Math.min(normalWakeAt, eventWakeAt));
  const bedtime = zone.stampAt(wake.at - options.targetMinutes * MINUTE_MS);
  const minutesLeft = Math.floor(minutesBetween(current, wake));
  return {
    wake,
    bedtime,
    firstEvent: eventAt === null ? null : zone.stampAt(eventAt),
    wakeSetBy: eventWakeAt < normalWakeAt ? "event" : "normal-wake-time",
    beforeDawn: wake.at < zone.instantOf(wakeDate, options.dawnMinute),
    bedtimePassed: bedtime.at < now,
    possibleMinutes: Math.min(options.targetMinutes, Math.max(0, minutesLeft)),
  };
}
