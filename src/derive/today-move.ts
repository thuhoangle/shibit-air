import { readActiveWeek } from "#app/derive/active.ts";
import type { Health } from "#app/derive/health.ts";

export type MoveCard = {
  readonly total: number;
  readonly note: string;
  readonly width: number;
  readonly dots: readonly { readonly x: number; readonly r: number; readonly isToday: boolean }[];
  readonly summary: string;
};

const DOT_GAP = 1.3;
/** The area of a dot follows the minutes; a day without any still gets a small one. */
const dotRadius = (minutes: number) => Math.max(2.5, 1.86 * Math.sqrt(minutes));

export function readMoveCard(health: Health): MoveCard | null {
  const week = readActiveWeek(health);
  if (!week) return null;
  const { total, goal, days } = week;
  const dots: { x: number; r: number; isToday: boolean }[] = [];
  let edge = 0;
  for (const { minutes, isToday } of days) {
    if (minutes === null) continue;
    const r = dotRadius(minutes);
    dots.push({ x: edge + r, r, isToday });
    edge += 2 * r + DOT_GAP;
  }
  const missing = days.length - dots.length;
  const progress = total < goal ? `Còn ${goal - total} phút là đủ ${goal}` : `Đã đủ ${goal} phút`;
  return {
    total,
    note: missing > 0 ? `Có ${missing} ngày chưa có số` : progress,
    width: edge - DOT_GAP,
    dots,
    summary: days
      .map(({ name, minutes }) => `${name} ${minutes === null ? "chưa có số" : `${minutes} phút`}`)
      .join(", "),
  };
}
