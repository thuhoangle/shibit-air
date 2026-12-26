import { LATE_WORKOUT_DEFAULTS, type LocalDate, compareLateWorkouts, localDate } from "tinh-toan";
import { addDays, minutesBetween } from "tinh-toan/time.ts";
import { type Health, datesEndingOn } from "#app/derive/health.ts";
import type { WorkoutRecord } from "#shared/snapshot.ts";
import {
  clockTime,
  oneDecimal,
  shortWeekday,
  duration,
  wholeNumber,
  weekdayIndex,
  weekdayName,
} from "#shared/format.ts";

export const ACTIVE_GOAL = 150;
const SAME_SLEEP_MINUTES = 10;

export type ActiveDay = {
  readonly date: LocalDate;
  readonly name: string;
  /** Null when the day has no record, which is different from 0. */
  readonly minutes: number | null;
  readonly isToday: boolean;
};

export type ActiveWeek = {
  readonly total: number;
  readonly goal: number;
  /** Seven days, oldest first, ending today. */
  readonly days: readonly ActiveDay[];
  readonly title: string;
  readonly note: string;
};

/** Active minutes of the last seven days, or null when the source has none of them. */
export function readActiveWeek({ snapshot, today }: Health): ActiveWeek | null {
  const byDate = new Map(snapshot.activeMinutes?.map(({ date, value }) => [date, value]));
  const days = datesEndingOn(today, 7).map((date) => ({
    date,
    name: date === today ? "Nay" : shortWeekday(date),
    minutes: byDate.get(date) ?? null,
    isToday: date === today,
  }));
  const missing = days.filter(({ minutes }) => minutes === null).length;
  if (missing === days.length) return null;
  const total = Math.round(days.reduce((sum, { minutes }) => sum + (minutes ?? 0), 0));
  const left = ACTIVE_GOAL - total;
  const gap = missing > 0 ? ` Có ${missing} ngày chưa có số.` : "";
  return {
    total,
    goal: ACTIVE_GOAL,
    days,
    title: left > 0 ? `Còn ${duration(left)} là đủ tuần này` : "Tuần này vận động đủ rồi",
    note: `${wholeNumber(total)} trên ${ACTIVE_GOAL} phút vận động.${gap}`,
  };
}

// Names from the ExerciseType list in the Google Health API v4 reference.
const WORKOUT_NAMES: Readonly<Record<string, string>> = {
  RUNNING: "Chạy bộ",
  INCLINE_RUN: "Chạy dốc",
  WALKING: "Đi bộ",
  POWER_WALKING: "Đi bộ nhanh",
  NORDIC_WALKING: "Đi bộ",
  INCLINE_WALK: "Đi bộ dốc",
  HIKING: "Leo núi",
  BIKING: "Đạp xe",
  OUTDOOR_BIKE: "Đạp xe",
  MOUNTAIN_BIKE: "Đạp xe địa hình",
  ELECTRIC_BIKE: "Đạp xe điện",
  STATIONARY_BIKE: "Đạp xe tại chỗ",
  ELLIPTICAL: "Máy elip",
  ROWING_MACHINE: "Máy chèo",
  STRENGTH_TRAINING: "Tập tạ",
  FUNCTIONAL_STRENGTH_TRAINING: "Tập sức mạnh",
  FREE_WEIGHTS: "Tập tạ",
  POWERLIFTING: "Tập tạ",
  BODY_WEIGHT: "Tập không dụng cụ",
  CORE_TRAINING: "Tập cơ bụng",
  CIRCUIT_TRAINING: "Tập xoay vòng",
  CARDIO_WORKOUT: "Tập cardio",
  AEROBIC_WORKOUT: "Thể dục nhịp điệu",
  HIIT: "HIIT",
  INTERVAL_WORKOUT: "Tập ngắt quãng",
  YOGA: "Yoga",
  PILATES: "Pilates",
  STRETCHING: "Giãn cơ",
  MEDITATE: "Thiền",
  DANCING: "Nhảy",
  JUMPING_ROPE: "Nhảy dây",
  BADMINTON: "Cầu lông",
  TENNIS: "Tennis",
  PICKELBALL: "Pickleball",
  BASKETBALL: "Bóng rổ",
  SOCCER: "Bóng đá",
  VOLLEYBALL: "Bóng chuyền",
  BOXING: "Boxing",
  INDOOR_CLIMBING: "Leo núi trong nhà",
};
const COUNTS = ["", "Một", "Hai", "Ba", "Bốn", "Năm", "Sáu", "Bảy", "Tám", "Chín", "Mười"];

export type WorkoutIcon = "run" | "bike" | "other";

export type WorkoutRow = {
  readonly id: string;
  readonly name: string;
  readonly icon: WorkoutIcon;
  readonly when: string;
  readonly distance: string | null;
  readonly duration: string;
};

export type WorkoutWeek = { readonly title: string; readonly rows: readonly WorkoutRow[] };

function workoutIcon(type: string): WorkoutIcon {
  if (/BIK/.test(type)) return "bike";
  return /RUN|WALK|HIKING/.test(type) ? "run" : "other";
}

function workoutName(type: string): string {
  return WORKOUT_NAMES[type] ?? (type.startsWith("SWIM") ? "Bơi" : "Buổi tập");
}

function shownDistance(meters: number | null): string | null {
  const kilometers = oneDecimal((meters ?? 0) / 1000);
  return kilometers === "0" ? null : `${kilometers} km`;
}

function toRow({ id, type, start, end, distanceMeters }: WorkoutRecord): WorkoutRow {
  return {
    id,
    name: workoutName(type),
    icon: workoutIcon(type),
    when: `${weekdayName(localDate(start))}, ${clockTime(start)}`,
    distance: shownDistance(distanceMeters),
    duration: duration(minutesBetween(start, end)),
  };
}

/** Workouts since Monday, newest first, or null when the source cannot supply them. */
export function readWorkoutWeek({ snapshot, today }: Health): WorkoutWeek | null {
  if (!snapshot.workouts) return null;
  const monday = addDays(today, -((weekdayIndex(today) + 6) % 7));
  const rows = snapshot.workouts
    .filter(({ start }) => localDate(start) >= monday && localDate(start) <= today)
    .toSorted((a, b) => b.start.at - a.start.at)
    .map(toRow);
  if (rows.length === 0) return { title: "Tuần này chưa có buổi tập nào", rows };
  return { title: `${COUNTS[rows.length] ?? rows.length} buổi tập tuần này`, rows };
}

export type LateWorkouts = { readonly title: string; readonly note: string };

function lateWording(difference: number, after: string): LateWorkouts {
  const amount = duration(Math.abs(difference));
  if (Math.abs(difference) < SAME_SLEEP_MINUTES) {
    return {
      title: "Tập muộn, vẫn ngủ như mọi khi",
      note: `Sau ${after}, đêm đó bạn ngủ gần bằng các đêm khác.`,
    };
  }
  const direction = difference < 0 ? "ít" : "nhiều";
  return {
    title: `Tập muộn thì ngủ ${direction} hơn`,
    note: `Sau ${after}, đêm đó bạn ngủ ${direction} hơn ${amount}.`,
  };
}

/** Null until there are enough nights in both groups. */
export function readLateWorkouts({ snapshot, nights }: Health): LateWorkouts | null {
  const workouts = snapshot.workouts ?? [];
  if (workouts.length === 0) return null;
  // Nights from before the first known workout would be counted as nights without one.
  const first = Math.min(...workouts.map(({ start }) => start.at));
  const result = compareLateWorkouts(
    nights.filter((night) => night.start.at >= first),
    workouts,
  );
  if (result.status !== "ok") return null;
  const hour = LATE_WORKOUT_DEFAULTS.lateWindow.startMinute / 60;
  return lateWording(Math.round(result.differenceMinutes), `${hour}:00`);
}
