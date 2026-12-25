import { MINUTE_MS } from "tinh-toan/time.ts";
import type { NightDetail, SleepStage, StageName } from "#shared/snapshot.ts";

const SAME_EPISODE_MINUTES = 15;
const SHORTEST_EPISODE_MINUTES = 5;

export type SleepCycle = readonly [SleepStage, ...SleepStage[]];

type Episode = { minutes: number; end: number; sleepSince: number };

const lengthOf = ({ start, end }: SleepStage): number => (end - start) / MINUTE_MS;

export function minutesIn(stages: readonly SleepStage[], name: StageName): number {
  return stages
    .filter((stage) => stage.name === name)
    .reduce((sum, stage) => sum + lengthOf(stage), 0);
}

/** Joins neighbours of the same stage and drops empty ones, so a spell is counted once. */
export function tidyStages(stages: readonly SleepStage[]): SleepStage[] {
  const tidy: SleepStage[] = [];
  for (const stage of stages.toSorted((a, b) => a.start - b.start)) {
    const previous = tidy.at(-1);
    if (stage.end <= stage.start) continue;
    if (previous?.name === stage.name && stage.start - previous.end < MINUTE_MS) {
      tidy[tidy.length - 1] = { ...previous, end: Math.max(previous.end, stage.end) };
    } else {
      tidy.push(stage);
    }
  }
  return tidy;
}

/** REM broken up by a little other sleep is one episode; time awake does not separate it. */
function remEpisodes(stages: readonly SleepStage[]): Episode[] {
  const episodes: Episode[] = [];
  for (const stage of stages) {
    const current = episodes.at(-1);
    if (stage.name === "rem") {
      if (current && current.sleepSince < SAME_EPISODE_MINUTES) {
        current.minutes += lengthOf(stage);
        current.end = stage.end;
        current.sleepSince = 0;
      } else {
        episodes.push({ minutes: lengthOf(stage), end: stage.end, sleepSince: 0 });
      }
    } else if (current && stage.name !== "awake") {
      current.sleepSince += lengthOf(stage);
    }
  }
  return episodes.filter(({ minutes }) => minutes >= SHORTEST_EPISODE_MINUTES);
}

/**
 * An estimate: a cycle ends when a REM episode ends, and what follows the last one stays with it.
 * A night without REM is one cycle.
 */
export function findCycles(stages: readonly SleepStage[]): SleepCycle[] {
  const ends = remEpisodes(stages)
    .slice(0, -1)
    .map(({ end }) => end);
  const cycles: [SleepStage, ...SleepStage[]][] = [];
  let passed = -1;
  for (const stage of stages) {
    const index = ends.filter((end) => end <= stage.start).length;
    const current = cycles.at(-1);
    if (current && index === passed) current.push(stage);
    else cycles.push([stage]);
    passed = index;
  }
  return cycles;
}

export const sumStages = (stages: readonly SleepStage[]): Record<StageName, number> => ({
  deep: minutesIn(stages, "deep"),
  rem: minutesIn(stages, "rem"),
  light: minutesIn(stages, "light"),
  awake: minutesIn(stages, "awake"),
});

/** Google's own totals, or the sum of the stages when it gave only those. */
export function stageTotals(detail: NightDetail | undefined): Record<StageName, number> | null {
  if (detail?.stageMinutes) return detail.stageMinutes;
  return detail?.stages?.length ? sumStages(detail.stages) : null;
}
