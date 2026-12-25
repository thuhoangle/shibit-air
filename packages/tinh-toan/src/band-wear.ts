import { requireAtLeast } from "./time.ts";

/** A stretch with heart rate readings, in epoch milliseconds. */
export type WornStretch = readonly [start: number, end: number];

type Span = { readonly start: number; readonly end: number };

export type WearInput = {
  /** When this person is usually asleep. */
  readonly night: Span;
  /** In time order, without overlaps. */
  readonly worn: readonly WornStretch[];
  /** Readings before this were not asked for, so nothing is known about them. */
  readonly checkedFrom: number;
  /** When the band last sent its data, or null when Google does not say. */
  readonly bandSyncAt: number | null;
};

export type NightWear =
  /** Measured for most of the night, so a missing sleep is still to come. */
  | { readonly status: "worn" }
  /** An edge is null when there is no reading on that side. */
  | { readonly status: "not-recorded"; readonly from: number | null; readonly to: number | null }
  /** Nothing has arrived for most of the night, so it cannot be judged yet. */
  | { readonly status: "not-synced"; readonly since: number | null };

export type WearOptions = {
  /** Share of the night a single gap must cover before the night counts as not recorded. */
  readonly minimumGapShare: number;
};

export const WEAR_DEFAULTS: WearOptions = { minimumGapShare: 0.5 };

type Gap = Extract<NightWear, { status: "not-recorded" }> & { readonly overlap: number };

function longestGap({ night, worn, checkedFrom }: WearInput, seenUntil: number): Gap | null {
  const starts = [null, ...worn.map(([, end]) => end)];
  const ends = [...worn.map(([start]) => start), null];
  let longest: Gap | null = null;
  for (const [index, from] of starts.entries()) {
    const to = ends[index] ?? null;
    const first = Math.max(from ?? checkedFrom, night.start);
    const last = Math.min(to ?? seenUntil, night.end);
    const overlap = last - first;
    if (overlap > (longest?.overlap ?? 0)) longest = { status: "not-recorded", from, to, overlap };
  }
  return longest;
}

function latest(times: readonly (number | null)[]): number | null {
  const known = times.filter((at) => at !== null);
  return known.length > 0 ? Math.max(...known) : null;
}

/** Says why a night has no sleep, from where the band did and did not measure a heart rate. */
export function readNightWear(input: WearInput, overrides: Partial<WearOptions> = {}): NightWear {
  const { minimumGapShare } = { ...WEAR_DEFAULTS, ...overrides };
  requireAtLeast("minimumGapShare", minimumGapShare, 0);
  const { night, worn, bandSyncAt } = input;
  const since = latest([bandSyncAt, worn.at(-1)?.[1] ?? null]);
  const enough = (night.end - night.start) * minimumGapShare;
  if (since === null || night.end - since >= enough) return { status: "not-synced", since };
  const gap = longestGap(input, since);
  if (!gap || gap.overlap < enough) return { status: "worn" };
  return { status: "not-recorded", from: gap.from, to: gap.to };
}
