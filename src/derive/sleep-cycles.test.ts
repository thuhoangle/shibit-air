import { expect, test } from "vitest";
import { findCycles, minutesIn, tidyStages } from "#app/derive/sleep-cycles.ts";
import type { SleepStage, StageName } from "#shared/snapshot.ts";

const MINUTE = 60_000;

function stagesOf(...parts: (readonly [StageName, number])[]): SleepStage[] {
  let at = 0;
  return parts.map(([name, minutes]) => {
    const start = at;
    at += minutes * MINUTE;
    return { name, start, end: at };
  });
}

const remPerCycle = (stages: SleepStage[]) =>
  findCycles(stages).map((cycle) => minutesIn(cycle, "rem"));

test("ends a cycle at each dream episode and keeps what follows the last one", () => {
  const cycles = findCycles(
    stagesOf(["light", 60], ["rem", 10], ["deep", 50], ["light", 30], ["rem", 25], ["light", 40]),
  );
  expect(cycles.map((cycle) => cycle.map(({ name }) => name))).toEqual([
    ["light", "rem"],
    ["deep", "light", "rem", "light"],
  ]);
});

test("a night without dreams, or with only a flicker of them, is one cycle", () => {
  expect(findCycles(stagesOf(["light", 60], ["deep", 200], ["awake", 9]))).toHaveLength(1);
  expect(remPerCycle(stagesOf(["light", 60], ["rem", 2], ["light", 90], ["rem", 20]))).toEqual([
    22,
  ]);
  expect(findCycles([])).toEqual([]);
});

const broken = (minutes: number) =>
  findCycles(stagesOf(["light", 60], ["rem", 10], ["light", minutes], ["rem", 10]));

test("counts dreams broken by less than 15 minutes of other sleep as one episode", () => {
  expect(broken(14)).toHaveLength(1);
  expect(broken(15)).toHaveLength(2);
});

test("time awake alone does not start a new cycle", () => {
  expect(remPerCycle(stagesOf(["light", 60], ["rem", 10], ["awake", 40], ["rem", 10]))).toEqual([
    20,
  ]);
});

test("finds seven cycles in a long night", () => {
  const night = Array.from({ length: 7 }, () => [
    ["light", 50] as const,
    ["rem", 20] as const,
  ]).flat();
  expect(remPerCycle(stagesOf(...night))).toEqual([20, 20, 20, 20, 20, 20, 20]);
});

test("joins neighbouring pieces of the same stage and drops empty ones", () => {
  const pieces = stagesOf(["deep", 10], ["light", 0], ["deep", 5], ["light", 3]);
  expect(tidyStages(pieces.toReversed())).toEqual([
    { name: "deep", start: 0, end: 15 * MINUTE },
    { name: "light", start: 15 * MINUTE, end: 18 * MINUTE },
  ]);
});
