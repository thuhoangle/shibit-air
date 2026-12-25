import { addDays } from "tinh-toan/time.ts";
import { curveHeights } from "#app/derive/cycle-curve.ts";
import { type CycleSummary, daysBetween } from "#app/derive/cycle.ts";
import type { Health } from "#app/derive/health.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import type { TextCard } from "#app/derive/sleep-cards.ts";
import type { Point } from "#app/ui/curve.ts";
import { shortDate } from "#shared/format.ts";

const MINIMUM_VALUES = 20;
/** Up to a week late is common, later than that a forgotten entry is as likely. */
const COMMON_LATE_DAYS = 7;
const LEFT = 24;
const RIGHT = 366;

export type LateCurve = {
  readonly points: readonly Point[];
  readonly dueX: number;
  /** Null when last night has no temperature, so the line stops earlier. */
  readonly today: Point | null;
};

export type LateCycle = {
  readonly sentence: Sentence;
  readonly dueLabel: string;
  readonly startDate: string;
  readonly todayDate: string;
  readonly curve: LateCurve | null;
  readonly wait: TextCard;
};

function lateCurve(health: Health, start: string, dueDay: number): LateCurve | null {
  const days = daysBetween(start, health.today);
  const values = health.snapshot.daily.sleepTemperature.filter(
    ({ date }) => date >= start && date <= health.today,
  );
  if (values.length < MINIMUM_VALUES) return null;
  const xOf = (day: number) => LEFT + (day * (RIGHT - LEFT)) / days;
  const heights = curveHeights(values.map(({ value }) => value));
  const points = values.map(({ date }, index): Point => [
    xOf(daysBetween(start, date)),
    heights[index] ?? 0,
  ]);
  const hasToday = values.at(-1)?.date === health.today;
  return { points, dueX: xOf(dueDay), today: hasToday ? (points.at(-1) ?? null) : null };
}

/** Null unless the next period is late, which a first guess of the length can never say. */
export function readLateCycle(health: Health, cycle: CycleSummary | null): LateCycle | null {
  if (!cycle || cycle.isFirstGuess || cycle.lateDays === 0) return null;
  const { start, range, lateDays } = cycle;
  const due = addDays(health.today, -lateDays);
  const dueDate = shortDate(due);
  const kind = range ? "muộn nhất" : "dự đoán";
  const reason =
    lateDays <= COMMON_LATE_DAYS
      ? "Trễ vài ngày là chuyện thường gặp."
      : "Có thể bạn quên ghi một kỳ.";
  return {
    sentence: [
      "Kỳ này ",
      { pill: `trễ ${lateDays} ngày`, tone: "screen" },
      ` so với ngày ${kind} `,
      { pill: dueDate, tone: "screen" },
      ".",
    ],
    dueLabel: `${range ? "Muộn nhất" : "Dự đoán"} ${dueDate}`,
    startDate: shortDate(start),
    todayDate: shortDate(health.today),
    curve: lateCurve(health, start, daysBetween(start, due)),
    wait: {
      title: "App đang tạm ngừng dự đoán",
      note: `${range ? "Kỳ sau" : "Ngày rụng trứng và kỳ sau"} sẽ hiện lại khi bạn ghi kỳ mới. ${reason} Nếu thấy lo, bạn hỏi bác sĩ nhé.`,
    },
  };
}
