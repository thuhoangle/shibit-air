import type { SleepBlock, SleepSession } from "tinh-toan";
import { MINUTE_MS } from "tinh-toan/time.ts";
import type { SleepStage, StageName } from "#shared/snapshot.ts";

/** Times are in seconds since 1970. */
type StageRow = readonly [type: string, start: number, end: number];
export type SessionStages = readonly [start: number, end: number, stages: readonly StageRow[]];

/** `name` is null for a kind of stage the app does not know. */
type Stretch = { readonly name: StageName | null; readonly start: number; readonly end: number };

const SECOND_MS = 1000;
const NAMES: Readonly<Record<string, StageName>> = {
  DEEP: "deep",
  REM: "rem",
  LIGHT: "light",
  AWAKE: "awake",
};

export function indexStages(
  sessions: readonly SessionStages[],
): ReadonlyMap<string, readonly StageRow[]> {
  return new Map(sessions.map(([start, end, stages]) => [`${start}-${end}`, stages]));
}

const keyOf = ({ start, end }: SleepSession): string =>
  `${Math.floor(start.at / SECOND_MS)}-${Math.floor(end.at / SECOND_MS)}`;

function toStretch([type, start, end]: StageRow): Stretch {
  return { name: NAMES[type] ?? null, start: start * SECOND_MS, end: end * SECOND_MS };
}

/**
 * Lays the parts of a night end to end, with the time between two parts as awake. A part without
 * stages becomes one stretch without a name.
 */
export function layOut(
  { segments }: SleepBlock,
  stagesOf: ReadonlyMap<string, readonly StageRow[]>,
): Stretch[] {
  const night: Stretch[] = [];
  let reached = segments[0]?.start.at ?? 0;
  const add = ({ name, start, end }: Stretch): void => {
    const from = Math.max(start, reached);
    if (end <= from) return;
    night.push({ name, start: from, end });
    reached = end;
  };
  for (const segment of segments) {
    const start = segment.start.at;
    const end = segment.end.at;
    add({ name: "awake", start: reached, end: start });
    const stages = (stagesOf.get(keyOf(segment)) ?? []).map(toStretch);
    if (stages.length === 0) add({ name: null, start, end });
    for (const stage of stages.toSorted((a, b) => a.start - b.start)) add(stage);
    reached = Math.max(reached, end);
  }
  return night;
}

/** Null when any stretch is unknown: a partial total would look like a short night. */
export function toStages(night: readonly Stretch[]): SleepStage[] | null {
  const stages: SleepStage[] = [];
  for (const { name, start, end } of night) {
    if (name === null) return null;
    stages.push({ name, start, end });
  }
  return stages.length > 0 ? stages : null;
}

export function sumMinutes(stages: readonly SleepStage[]): Record<StageName, number> {
  const total = { deep: 0, rem: 0, light: 0, awake: 0 };
  for (const { name, start, end } of stages) total[name] += end - start;
  const minutes = (name: StageName) => Math.round(total[name] / MINUTE_MS);
  return {
    deep: minutes("deep"),
    rem: minutes("rem"),
    light: minutes("light"),
    awake: minutes("awake"),
  };
}
