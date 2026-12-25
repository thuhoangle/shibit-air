import { requireAtLeast } from "./time.ts";

export type CycleSpread =
  | {
      readonly status: "regular" | "irregular";
      /** The lengths compared, in days, oldest first. */
      readonly lengths: readonly number[];
      readonly shortest: number;
      readonly longest: number;
    }
  | { readonly status: "not-enough-data"; readonly have: number; readonly need: number };

export type CycleSpreadOptions = {
  readonly recentCycles: number;
  readonly minimumCycles: number;
  /** FIGO 2018 and ACOG call a longer gap between shortest and longest irregular. */
  readonly largestRegularGapDays: number;
};

export const CYCLE_SPREAD_DEFAULTS: CycleSpreadOptions = {
  recentCycles: 6,
  minimumCycles: 3,
  largestRegularGapDays: 7,
};

/** Tells how much the latest cycle lengths differ. It names a pattern, never a condition. */
export function readCycleSpread(
  lengths: readonly number[],
  overrides: Partial<CycleSpreadOptions> = {},
): CycleSpread {
  const { recentCycles, minimumCycles, largestRegularGapDays } = {
    ...CYCLE_SPREAD_DEFAULTS,
    ...overrides,
  };
  requireAtLeast("minimumCycles", minimumCycles, 2);
  requireAtLeast("recentCycles", recentCycles, minimumCycles);
  const recent = lengths.slice(-recentCycles);
  if (recent.length < minimumCycles) {
    return { status: "not-enough-data", have: recent.length, need: minimumCycles };
  }
  const shortest = Math.min(...recent);
  const longest = Math.max(...recent);
  const status = longest - shortest > largestRegularGapDays ? "irregular" : "regular";
  return { status, lengths: recent, shortest, longest };
}
