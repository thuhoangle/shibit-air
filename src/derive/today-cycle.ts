import { type CycleSummary, type NextRange, daysLeft, readCycle } from "#app/derive/cycle.ts";
import type { Health } from "#app/derive/health.ts";
import { type Point, smoothPath, smoothPathHeight } from "#app/ui/curve.ts";
import { shortDate } from "#shared/format.ts";

export type CycleCard = {
  readonly title: string;
  readonly note: string;
  readonly isEmpty: boolean;
  /** Null when the place in the cycle is not known. */
  readonly mark: Point | null;
};

const WAVE: readonly Point[] = [
  [0, 44],
  [64, 58],
  [112, 10],
  [150, 38],
];
const WAVE_WIDTH = 150;
export const WAVE_PATH = smoothPath(WAVE);

function noteForRange(day: number, range: NextRange): string {
  const left = daysLeft(day, range);
  if (left === "only-today") return "Kỳ tới có thể là hôm nay";
  const from = left === "all" ? shortDate(range.from) : "từ nay";
  return `Kỳ tới ${from} đến ${shortDate(range.to)}`;
}

function noteFor({ day, lateDays, isFirstGuess, nextStart, range }: CycleSummary): string {
  if (range && lateDays === 0) return noteForRange(day, range);
  if (lateDays === 0) return `Kỳ tới khoảng ${shortDate(nextStart)}`;
  return isFirstGuess ? "Chưa đủ số để đoán kỳ tới" : `Trễ ${lateDays} ngày so với mọi khi`;
}

export function readCycleCard(health: Health): CycleCard {
  const cycle = readCycle(health);
  if (!cycle) {
    return {
      title: "Chưa ghi kỳ nào",
      note: "Ghi ngày bắt đầu kỳ gần nhất",
      isEmpty: true,
      mark: null,
    };
  }
  const { day, length } = cycle;
  const x = Math.min(day / length, 1) * WAVE_WIDTH;
  return {
    title: `Ngày ${day}`,
    note: noteFor(cycle),
    isEmpty: false,
    mark: cycle.phase === null ? null : [x, smoothPathHeight(WAVE, x)],
  };
}
