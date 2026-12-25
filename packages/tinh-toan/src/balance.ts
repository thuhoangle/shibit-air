import { addDays, localDate, requireAtLeast } from "./time.ts";
import type { LocalDate, Stamp } from "./time.ts";
import type { SleepBlock } from "./stitch.ts";

export type DayBalance = {
  readonly date: LocalDate;
  /** Night plus naps and any other sleep that ended on this date. */
  readonly minutesAsleep: number;
  readonly napMinutes: number;
  /** Positive when the day's sleep was longer than the target. */
  readonly differenceMinutes: number;
  readonly shortfallMinutes: number;
  readonly surplusMinutes: number;
  readonly provisional: boolean;
};

type BalanceDetails = {
  /** Days with a recorded night, oldest first. A nap alone does not count as a day. */
  readonly days: DayBalance[];
  /** Days without a night, or with a sleep of unknown length. */
  readonly missingDates: LocalDate[];
  /** True when today is one of those days; the period then ends yesterday. */
  readonly todayPending: boolean;
};

export type SleepBalance = BalanceDetails &
  (
    | {
        readonly status: "ok";
        readonly shortfallMinutes: number;
        readonly surplusMinutes: number;
        /** Surplus minus shortfall: negative means sleep is owed. */
        readonly balanceMinutes: number;
      }
    | { readonly status: "not-enough-data"; readonly have: number; readonly need: number }
  );

export type BalanceOptions = {
  /** Sleep wanted per day, naps included. */
  readonly targetMinutes: number;
  /** A difference up to this size counts as meeting the target. */
  readonly toleranceMinutes: number;
  readonly periodNights: number;
  readonly minimumNights: number;
};

export const BALANCE_DEFAULTS: BalanceOptions = {
  targetMinutes: 7 * 60 + 15,
  toleranceMinutes: 10,
  periodNights: 14,
  minimumNights: 5,
};

type SleepInput = Pick<SleepBlock, "date" | "minutesAsleep" | "provisional">;

function toDayBalance(
  night: SleepInput | undefined,
  naps: readonly SleepInput[],
  options: BalanceOptions,
): DayBalance | null {
  if (!night || night.minutesAsleep === null) {
    return null;
  }
  let napMinutes = 0;
  for (const nap of naps) {
    if (nap.minutesAsleep === null) {
      return null;
    }
    napMinutes += nap.minutesAsleep;
  }
  const minutesAsleep = night.minutesAsleep + napMinutes;
  const differenceMinutes = minutesAsleep - options.targetMinutes;
  const counted = Math.abs(differenceMinutes) > options.toleranceMinutes ? differenceMinutes : 0;
  return {
    date: night.date,
    minutesAsleep,
    napMinutes,
    differenceMinutes,
    shortfallMinutes: Math.max(0, -counted),
    surplusMinutes: Math.max(0, counted),
    provisional: [night, ...naps].some((sleep) => sleep.provisional),
  };
}

/** Compares each day's sleep with the target. A surplus minute cancels one shortfall minute. */
export function sleepBalance(
  sleep: { readonly nights: readonly SleepInput[]; readonly otherSleeps: readonly SleepInput[] },
  now: Stamp,
  overrides: Partial<BalanceOptions> = {},
): SleepBalance {
  const options = { ...BALANCE_DEFAULTS, ...overrides };
  requireAtLeast("targetMinutes", options.targetMinutes, 1);
  requireAtLeast("toleranceMinutes", options.toleranceMinutes, 0);
  requireAtLeast("periodNights", options.periodNights, 1);
  requireAtLeast("minimumNights", options.minimumNights, 1);

  const nightByDate = new Map(sleep.nights.map((night) => [night.date, night]));
  const balanceOn = (date: LocalDate): DayBalance | null => {
    const naps = sleep.otherSleeps.filter((nap) => nap.date === date);
    return toDayBalance(nightByDate.get(date), naps, options);
  };
  const today = localDate(now);
  const todayPending = balanceOn(today) === null;
  const lastDate = todayPending ? addDays(today, -1) : today;

  const days: DayBalance[] = [];
  const missingDates: LocalDate[] = [];
  let shortfallMinutes = 0;
  let surplusMinutes = 0;
  for (let daysBack = options.periodNights - 1; daysBack >= 0; daysBack -= 1) {
    const date = addDays(lastDate, -daysBack);
    const day = balanceOn(date);
    if (day) {
      days.push(day);
      shortfallMinutes += day.shortfallMinutes;
      surplusMinutes += day.surplusMinutes;
    } else {
      missingDates.push(date);
    }
  }

  const details = { days, missingDates, todayPending };
  if (days.length < options.minimumNights) {
    const need = options.minimumNights;
    return { ...details, status: "not-enough-data", have: days.length, need };
  }
  const balanceMinutes = surplusMinutes - shortfallMinutes;
  return { ...details, status: "ok", shortfallMinutes, surplusMinutes, balanceMinutes };
}
