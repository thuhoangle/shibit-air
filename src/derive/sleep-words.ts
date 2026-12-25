import type { LastSleep } from "#app/derive/health.ts";
import { spokenDuration } from "#shared/format.ts";

type MeasuredSleep = Extract<LastSleep, { readonly minutes: number }>;

/** Finishes "ngủ 6g 15p" the same way on every screen. */
export function balanceWords(sleep: MeasuredSleep): string {
  if (sleep.status === "provisional") return ", Google còn đang tính.";
  if (sleep.status === "unknown-nap") return ". Chưa rõ giấc ngày bạn ngủ bao lâu.";
  const { differenceMinutes: difference, napMinutes } = sleep;
  const by = spokenDuration(Math.abs(difference));
  const verdict = difference < 0 ? `thiếu ${by}` : `dư ${by}`;
  const words = difference === 0 ? "đủ giấc" : verdict;
  return napMinutes > 0 ? `, thêm giấc ngày thì ${words}.` : `, ${words}.`;
}
