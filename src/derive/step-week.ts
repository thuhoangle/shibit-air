import type { LocalDate } from "tinh-toan";
import { type Health, average, datesEndingOn } from "#app/derive/health.ts";
import { STEP_GOAL } from "#app/derive/today.ts";
import { shortDate, shortWeekday, weekdayName, wholeNumber } from "#shared/format.ts";

const DAYS = 7;

type Readout = { readonly head: string; readonly text: string };

export type StepBar = Readout & {
  readonly date: LocalDate;
  readonly name: string;
  /** Share of the drawing's height, or null when the day has no record. */
  readonly height: number | null;
  readonly isEnough: boolean;
};

export type StepWeek = {
  /** Seven days, oldest first, ending today. */
  readonly bars: readonly StepBar[];
  /** Height of the goal line, as a share of the drawing. */
  readonly goal: number;
  readonly summary: Readout;
};

function describeDay(date: LocalDate, steps: number | null, isToday: boolean): Readout {
  const name = isToday ? "Hôm nay" : `${weekdayName(date)} ${shortDate(date)}`;
  if (steps === null) return { head: `${name}, chưa có số`, text: "Không có bước nào được gửi." };
  const head = `${name}, ${wholeNumber(steps)} bước`;
  if (steps >= STEP_GOAL) return { head, text: `Đủ ${wholeNumber(STEP_GOAL)} bước.` };
  const left = wholeNumber(STEP_GOAL - Math.round(steps));
  return { head, text: isToday ? `Thêm ${left} nữa là đủ.` : `Thiếu ${left} bước.` };
}

function summarize(known: readonly number[], before: readonly number[]): Readout {
  const enough = known.filter((steps) => steps >= STEP_GOAL).length;
  const goal = wholeNumber(STEP_GOAL);
  const usual = average(before);
  const mean = usual === null ? "" : `Trung bình ${wholeNumber(usual)} bước một ngày. `;
  return {
    head: `${enough} trên ${known.length} ngày đủ ${goal} bước`,
    text: `${mean}Vạch chấm là ${goal}. Chạm để xem từng ngày.`,
  };
}

/** Whole days, for when the steps of each hour are not known. Null without any step to draw. */
export function readStepWeek({ snapshot, today }: Health): StepWeek | null {
  const byDate = new Map(snapshot.steps.map(({ date, value }) => [date, value]));
  const days = datesEndingOn(today, DAYS).map((date) => ({
    date,
    steps: byDate.get(date) ?? null,
  }));
  const known = days.flatMap(({ steps }) => (steps === null ? [] : [steps]));
  const top = Math.max(STEP_GOAL, ...known);
  if (!known.some((steps) => steps > 0)) return null;
  return {
    bars: days.map(({ date, steps }) => ({
      date,
      name: date === today ? "Nay" : shortWeekday(date),
      height: steps === null ? null : steps / top,
      isEnough: (steps ?? 0) >= STEP_GOAL,
      ...describeDay(date, steps, date === today),
    })),
    goal: STEP_GOAL / top,
    summary: summarize(
      known,
      days.flatMap(({ date, steps }) => (steps === null || date === today ? [] : [steps])),
    ),
  };
}
