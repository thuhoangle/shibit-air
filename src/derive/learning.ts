import { type Health, lastSleep } from "#app/derive/health.ts";
import { MINIMUM_NIGHTS, settledNights } from "#app/derive/sleep-usual.ts";

export type Learning = {
  readonly have: number;
  readonly need: number;
  readonly progress: string;
};

/** The first two weeks, when there is no usual to compare with. Null once there is one. */
export function readLearning(health: Health): Learning | null {
  const before = settledNights(health).length;
  if (before >= MINIMUM_NIGHTS) return null;
  const last = health.nightOn(health.today);
  const have = before + (last && !last.provisional ? 1 : 0);
  return { have, need: MINIMUM_NIGHTS, progress: `Đã có ${have} trên ${MINIMUM_NIGHTS} ngày` };
}

/** Short enough last night for gentler advice, which waits until the first two weeks are over. */
export function sleptLittle(health: Health): boolean {
  const sleep = lastSleep(health);
  return sleep.status === "ok" && sleep.differenceMinutes <= -45 && !readLearning(health);
}

export const LEARNING_TITLE = "Đang học mức quen của bạn";

const isFull = ({ have, need }: Learning): boolean => have >= need;

export function learningNote(learning: Learning): string {
  return isFull(learning)
    ? "Đã đủ ngày. Từ đêm sau app biết số nào là cao hay thấp với riêng bạn."
    : `Đủ ${learning.need} ngày, app mới biết số nào là cao hay thấp với riêng bạn.`;
}

export function sleepLearningNote({ balance }: Health, learning: Learning): string {
  const compare = isFull(learning)
    ? "Đã đủ ngày. Từ đêm sau app so được với mọi khi."
    : `Đủ ${learning.need} ngày, app mới so từng đêm với mọi khi.`;
  if (balance.status === "ok") return compare;
  const { need, have } = balance;
  return `${compare} Cán cân ngủ cần ${need} đêm, còn ${need - have} đêm nữa.`;
}
