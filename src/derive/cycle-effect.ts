import type { DailyValue, LocalDate } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { average } from "#app/derive/health.ts";

export type CycleEffectOptions = {
  /** Length of the phase before a period; 14 days is the usual estimate from ovulation on. */
  readonly daysBefore: number;
  readonly minimumCycles: number;
  readonly minimumDaysPerPhase: number;
  /** Outside these lengths a period was probably not logged, so the phases are unknown. */
  readonly cycleDays: { readonly min: number; readonly max: number };
};

export const CYCLE_EFFECT_DEFAULTS: CycleEffectOptions = {
  daysBefore: 14,
  minimumCycles: 2,
  minimumDaysPerPhase: 7,
  cycleDays: { min: 21, max: 45 },
};

export type CycleEffect =
  | {
      readonly status: "ok";
      readonly cycles: number;
      /** Average before a period minus the rest of the same cycle, averaged over the cycles. */
      readonly difference: number;
    }
  | { readonly status: "not-enough-data"; readonly have: number; readonly need: number };

function differenceInCycle(
  values: readonly DailyValue[],
  [start, next]: readonly [LocalDate, LocalDate],
  { daysBefore, minimumDaysPerPhase, cycleDays }: CycleEffectOptions,
): number | null {
  if (next < addDays(start, cycleDays.min) || next > addDays(start, cycleDays.max)) return null;
  const phaseStart = addDays(next, -daysBefore);
  const inCycle = values.filter(
    ({ date, value }) => date >= start && date < next && Number.isFinite(value),
  );
  const before = inCycle.filter(({ date }) => date >= phaseStart).map(({ value }) => value);
  const rest = inCycle.filter(({ date }) => date < phaseStart).map(({ value }) => value);
  if (Math.min(before.length, rest.length) < minimumDaysPerPhase) return null;
  return (average(before) ?? 0) - (average(rest) ?? 0);
}

/** Compares the days before a period with the rest of the cycle, over finished cycles only. */
export function compareBeforePeriod(
  values: readonly DailyValue[],
  periodStarts: readonly LocalDate[],
  overrides: Partial<CycleEffectOptions> = {},
): CycleEffect {
  const options = { ...CYCLE_EFFECT_DEFAULTS, ...overrides };
  const starts = [...new Set(periodStarts)].toSorted();
  const differences = starts.flatMap((start, index) => {
    const next = starts[index + 1];
    const difference = next ? differenceInCycle(values, [start, next], options) : null;
    return difference === null ? [] : [difference];
  });
  const have = differences.length;
  const mean = average(differences);
  if (mean === null || have < options.minimumCycles) {
    return { status: "not-enough-data", have, need: options.minimumCycles };
  }
  return { status: "ok", cycles: have, difference: mean };
}
