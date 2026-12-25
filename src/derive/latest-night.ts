import type { SleepBlock } from "tinh-toan";
import type { Health } from "#app/derive/health.ts";
import { stageTotals } from "#app/derive/sleep-cycles.ts";
import { usualStage } from "#app/derive/sleep-usual.ts";
import { clockTime, duration, shortDate, weekdayName } from "#shared/format.ts";
import type { StageName } from "#shared/snapshot.ts";

export type LatestStage = {
  readonly name: string;
  readonly time: string;
  readonly usual: string | null;
};

export type LatestNight = {
  readonly morning: string;
  readonly time: string;
  readonly span: string;
  /** Empty when Google gave no stages for that night. */
  readonly stages: readonly LatestStage[];
};

const STAGES: readonly (readonly [StageName, string])[] = [
  ["deep", "Ngủ sâu"],
  ["rem", "Ngủ mơ (REM)"],
];

function readStages(health: Health, { date }: SleepBlock): LatestStage[] {
  const totals = stageTotals(health.snapshot.nightDetails.find((detail) => detail.date === date));
  if (!totals) return [];
  return STAGES.map(([id, name]) => {
    const usual = usualStage(health, id);
    return {
      name,
      time: duration(totals[id]),
      usual: usual && `thường ${duration(usual.middle)}`,
    };
  });
}

/** The newest finished night before last night, named by its morning. */
export function readLatestNight(health: Health): LatestNight | null {
  const night = health.nights.findLast(
    ({ date, minutesAsleep, provisional }) =>
      date < health.today && minutesAsleep !== null && !provisional,
  );
  if (!night || night.minutesAsleep === null) return null;
  const weekday = weekdayName(night.date).replace(/^Thứ/, "thứ");
  return {
    morning: `Sáng ${weekday} ${shortDate(night.date)}`,
    time: duration(night.minutesAsleep),
    span: `${clockTime(night.start)} đến ${clockTime(night.end)}`,
    stages: readStages(health, night),
  };
}
