import { isInWindow, localDate, localMinuteOfDay, minutesBetween, requireAtLeast } from "./time.ts";
import type { ClockWindow, LocalDate, Stamp } from "./time.ts";
import type { SleepSession } from "./types.ts";

export type SleepBlock = {
  /** Local date of waking up, which is how Google dates HRV and breathing rate. */
  readonly date: LocalDate;
  readonly start: Stamp;
  readonly end: Stamp;
  /** Null when any segment has no usable sleep time. */
  readonly minutesAsleep: number | null;
  readonly gapMinutes: number;
  /** True while Google is still processing a segment, so numbers may change. */
  readonly provisional: boolean;
  /** Original sessions in time order; more than one means the block was merged. */
  readonly segments: readonly SleepSession[];
};

export type StitchResult = {
  /** At most one per date, oldest first. */
  readonly nights: SleepBlock[];
  /** Naps, evening dozes and any second sleep that ended on the same date as the night. */
  readonly otherSleeps: SleepBlock[];
  /** Repeated copies of a session that was already counted. */
  readonly duplicates: SleepSession[];
};

export type StitchOptions = {
  readonly maxGapMinutes: number;
  readonly nightWindow: ClockWindow;
  readonly longSleepMinutes: number;
  /** A shorter sleep that starts in the evening and ends before midnight is not part of the night. */
  readonly eveningDozeMinutes: number;
};

/**
 * Fitbit starts a new session after about 60 minutes awake, so a limit of 60 would merge nothing.
 * Google gives up on stages at a 2-hour gap inside a sleep, which sets the upper end.
 */
export const STITCH_DEFAULTS: StitchOptions = {
  maxGapMinutes: 120,
  nightWindow: { startMinute: 20 * 60, endMinute: 12 * 60 },
  longSleepMinutes: 180,
  eveningDozeMinutes: 60,
};

function overlapMinutes(a: SleepSession, b: SleepSession): number {
  const start = a.start.at > b.start.at ? a.start : b.start;
  const end = a.end.at < b.end.at ? a.end : b.end;
  return Math.max(0, minutesBetween(start, end));
}

function lengthOf(sleep: { readonly start: Stamp; readonly end: Stamp }): number {
  return minutesBetween(sleep.start, sleep.end);
}

/** Longest first; of equal copies, the one that knows its sleep time and is finished. */
function byCompleteness(a: SleepSession, b: SleepSession): number {
  return (
    lengthOf(b) - lengthOf(a) ||
    Number(a.minutesAsleep === null) - Number(b.minutesAsleep === null) ||
    Number(a.processed === false) - Number(b.processed === false)
  );
}

function removeDuplicates(sessions: readonly SleepSession[]): {
  kept: SleepSession[];
  duplicates: SleepSession[];
} {
  const kept: SleepSession[] = [];
  const duplicates: SleepSession[] = [];
  for (const session of sessions.toSorted(byCompleteness)) {
    const isCopy = kept.some((other) => overlapMinutes(session, other) >= lengthOf(session) / 2);
    (isCopy ? duplicates : kept).push(session);
  }
  return { kept: kept.toSorted((a, b) => a.start.at - b.start.at), duplicates };
}

function toBlock(segments: readonly [SleepSession, ...SleepSession[]]): SleepBlock {
  let [{ end }] = segments;
  let asleep: number | null = 0;
  let gapMinutes = 0;
  let previous: SleepSession | undefined;
  for (const segment of segments) {
    const overlap: number = previous ? overlapMinutes(previous, segment) : 0;
    asleep =
      asleep === null || segment.minutesAsleep === null
        ? null
        : asleep + Math.max(0, segment.minutesAsleep - overlap);
    gapMinutes += previous ? Math.max(0, minutesBetween(previous.end, segment.start)) : 0;
    end = segment.end.at > end.at ? segment.end : end;
    previous = segment;
  }
  return {
    date: localDate(end),
    start: segments[0].start,
    end,
    minutesAsleep: asleep === null ? null : Math.round(asleep),
    gapMinutes,
    provisional: segments.some((segment) => segment.processed === false),
    segments,
  };
}

function endsSameEvening(sleep: Pick<SleepBlock, "start" | "end">, window: ClockWindow): boolean {
  return (
    localMinuteOfDay(sleep.start) >= window.startMinute &&
    localDate(sleep.start) === localDate(sleep.end)
  );
}

function isNight(block: SleepBlock, options: StitchOptions): boolean {
  if (lengthOf(block) >= options.longSleepMinutes) {
    return true;
  }
  return (
    isInWindow(localMinuteOfDay(block.start), options.nightWindow) &&
    !endsSameEvening(block, options.nightWindow)
  );
}

function continuesNight(
  previous: SleepSession,
  next: SleepSession,
  options: StitchOptions,
): boolean {
  const startsAtNight = (session: SleepSession): boolean =>
    isInWindow(localMinuteOfDay(session.start), options.nightWindow);
  const isDoze =
    lengthOf(previous) < options.eveningDozeMinutes &&
    endsSameEvening(previous, options.nightWindow);
  return (
    !isDoze &&
    minutesBetween(previous.end, next.start) <= options.maxGapMinutes &&
    startsAtNight(next) &&
    (startsAtNight(previous) || lengthOf(previous) >= options.longSleepMinutes)
  );
}

function mergeSessions(sessions: readonly SleepSession[], options: StitchOptions): SleepBlock[] {
  const groups: [SleepSession, ...SleepSession[]][] = [];
  for (const session of sessions) {
    const group = groups.at(-1);
    const previous = group?.at(-1);
    if (group && previous && continuesNight(previous, session, options)) {
      group.push(session);
    } else {
      groups.push([session]);
    }
  }
  return groups.map(toBlock);
}

/**
 * Merges sessions that one wake-up split apart, and keeps naps separate.
 *
 * Google's `nap` and `mainSleep` flags are not used: half of a broken night is under 3 hours, so
 * it carries the same markers as a nap.
 */
export function stitchNights(
  sessions: readonly SleepSession[],
  overrides: Partial<StitchOptions> = {},
): StitchResult {
  const options = { ...STITCH_DEFAULTS, ...overrides };
  requireAtLeast("maxGapMinutes", options.maxGapMinutes, 0);
  const { kept, duplicates } = removeDuplicates(sessions);
  const blocks = mergeSessions(kept, options);

  const longestByDate = new Map<LocalDate, SleepBlock>();
  for (const block of blocks.filter((candidate) => isNight(candidate, options))) {
    const rival = longestByDate.get(block.date);
    if (!rival || lengthOf(block) > lengthOf(rival)) {
      longestByDate.set(block.date, block);
    }
  }
  const nights = new Set(longestByDate.values());
  return {
    nights: [...nights],
    otherSleeps: blocks.filter((block) => !nights.has(block)),
    duplicates,
  };
}
