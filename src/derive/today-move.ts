import { type ActiveWeek, readActiveWeek } from "#app/derive/active.ts";
import { outdatedSince } from "#app/derive/connection.ts";
import type { Health } from "#app/derive/health.ts";

export type MoveCard = {
  readonly title: string;
  readonly total: number;
  readonly note: string;
  readonly width: number;
  readonly dots: readonly { readonly x: number; readonly r: number; readonly isToday: boolean }[];
  readonly summary: string;
};

const DOT_GAP = 1.3;
/** The area of a dot follows the minutes; a day without any still gets a small one. */
const dotRadius = (minutes: number) => Math.max(2.5, 1.86 * Math.sqrt(minutes));

function progress({ total, goal }: ActiveWeek, isNew: boolean, since: string | null): string {
  if (total >= goal) return `Đã đủ ${goal} phút`;
  if (isNew) return `Mỗi tuần nên đủ ${goal}`;
  const left = `${goal - total} phút`;
  return since ? `Tới ${since}, còn ${left}` : `Còn ${left} là đủ ${goal}`;
}

/** Days before the first record ever are not gaps: the band was not in use yet. */
function describe(week: ActiveWeek, health: Health): { title: string; note: string } {
  const [first = ""] = (health.snapshot.activeMinutes ?? []).map(({ date }) => date).toSorted();
  const inUse = week.days.filter(({ date }) => date >= first);
  const missing = inUse.filter(({ minutes }) => minutes === null);
  const isNew = inUse.length < week.days.length;
  const title = isNew ? `Vận động, ${inUse.length} ngày đầu` : "Vận động 7 ngày";
  if (missing.length === 0) return { title, note: progress(week, isNew, outdatedSince(health)) };
  return missing.every(({ isToday }) => isToday)
    ? { title: "Vận động, tới hôm qua", note: "Hôm nay chưa có số" }
    : { title, note: `Có ${missing.length} ngày chưa có số` };
}

export function readMoveCard(health: Health): MoveCard | null {
  const week = readActiveWeek(health);
  if (!week) return null;
  const { total, days } = week;
  const dots: { x: number; r: number; isToday: boolean }[] = [];
  let edge = 0;
  for (const { minutes, isToday } of days) {
    if (minutes === null) continue;
    const r = dotRadius(minutes);
    dots.push({ x: edge + r, r, isToday });
    edge += 2 * r + DOT_GAP;
  }
  return {
    ...describe(week, health),
    total,
    width: edge - DOT_GAP,
    dots,
    summary: days
      .map(({ name, minutes }) => `${name} ${minutes === null ? "chưa có số" : `${minutes} phút`}`)
      .join(", "),
  };
}
