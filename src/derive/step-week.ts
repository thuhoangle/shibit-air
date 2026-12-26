import type { LocalDate } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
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

type Day = {
  readonly date: LocalDate;
  readonly steps: number | null;
  readonly isToday: boolean;
  /** The band has sent everything up to midnight. */
  readonly isWhole: boolean;
};

function describeDay({ date, steps, isToday, isWhole }: Day): Readout {
  const name = isToday ? "Hôm nay" : `${weekdayName(date)} ${shortDate(date)}`;
  if (steps === null) return { head: `${name}, chưa có số`, text: "Không có bước nào được gửi." };
  const head = `${name}, ${wholeNumber(steps)} bước`;
  if (steps >= STEP_GOAL) return { head, text: `Đủ ${wholeNumber(STEP_GOAL)} bước.` };
  const left = wholeNumber(STEP_GOAL - Math.round(steps));
  if (isToday) return { head, text: `Thêm ${left} nữa là đủ.` };
  return { head, text: isWhole ? `Thiếu ${left} bước.` : "Vòng chưa gửi đủ số của ngày này." };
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
export function readStepWeek({ snapshot, today, zone }: Health): StepWeek | null {
  const byDate = new Map(snapshot.steps.map(({ date, value }) => [date, value]));
  const sentUntil = snapshot.bandSyncAt ?? Number.POSITIVE_INFINITY;
  const days = datesEndingOn(today, DAYS).map((date) => ({
    date,
    steps: byDate.get(date) ?? null,
    isToday: date === today,
    isWhole: date !== today && sentUntil >= zone.instantOf(addDays(date, 1), 0),
  }));
  const known = days.flatMap(({ steps }) => (steps === null ? [] : [steps]));
  const top = Math.max(STEP_GOAL, ...known);
  if (!known.some((steps) => steps > 0)) return null;
  return {
    bars: days.map((day) => ({
      date: day.date,
      name: day.isToday ? "Nay" : shortWeekday(day.date),
      height: day.steps === null ? null : day.steps / top,
      isEnough: (day.steps ?? 0) >= STEP_GOAL,
      ...describeDay(day),
    })),
    goal: STEP_GOAL / top,
    summary: summarize(
      known,
      days.flatMap(({ steps, isWhole }) => (steps === null || !isWhole ? [] : [steps])),
    ),
  };
}
