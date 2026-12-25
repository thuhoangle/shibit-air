import { isInWindow, localMinuteOfDay, minutesBetween, requireAtLeast } from "./time.ts";
import type { ClockWindow } from "./time.ts";
import type { SleepBlock } from "./stitch.ts";
import type { Workout } from "./types.ts";

type Night = Pick<SleepBlock, "start" | "end" | "minutesAsleep" | "provisional">;

export type LateWorkoutComparison =
  | {
      readonly status: "ok";
      readonly afterLateWorkout: { readonly nights: number; readonly averageMinutes: number };
      readonly otherNights: { readonly nights: number; readonly averageMinutes: number };
      /** Late-workout average minus the other average. It says nothing about cause. */
      readonly differenceMinutes: number;
    }
  | {
      readonly status: "not-enough-data";
      readonly afterLateWorkout: { readonly nights: number };
      readonly otherNights: { readonly nights: number };
      readonly need: number;
    };

export type LateWorkoutOptions = {
  /** A workout is late when it ends inside this local window. */
  readonly lateWindow: ClockWindow;
  readonly minimumWorkoutMinutes: number;
  readonly ignoredTypes: readonly string[];
  readonly minimumNightsPerGroup: number;
  /** Longest wait between a workout and the night it is linked to. */
  readonly maximumHoursToSleep: number;
};

export const LATE_WORKOUT_DEFAULTS: LateWorkoutOptions = {
  lateWindow: { startMinute: 19 * 60, endMinute: 4 * 60 },
  minimumWorkoutMinutes: 20,
  ignoredTypes: ["WALKING", "STRETCHING", "MEDITATE"],
  minimumNightsPerGroup: 5,
  maximumHoursToSleep: 12,
};

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Links by elapsed time, so a workout that ends after midnight still finds its night. */
function nightAfter(
  workout: Workout,
  nights: readonly Night[],
  maximumHours: number,
): Night | undefined {
  const next = nights.find((night) => night.start.at >= workout.start.at);
  return next && minutesBetween(workout.end, next.start) <= maximumHours * 60 ? next : undefined;
}

function isLateWorkout(workout: Workout, options: LateWorkoutOptions): boolean {
  return (
    isInWindow(localMinuteOfDay(workout.end), options.lateWindow) &&
    minutesBetween(workout.start, workout.end) >= options.minimumWorkoutMinutes &&
    !options.ignoredTypes.includes(workout.type)
  );
}

/** Compares average sleep after late workouts with all other nights in `nights`. */
export function compareLateWorkouts(
  nights: readonly Night[],
  workouts: readonly Workout[],
  overrides: Partial<LateWorkoutOptions> = {},
): LateWorkoutComparison {
  const options = { ...LATE_WORKOUT_DEFAULTS, ...overrides };
  requireAtLeast("minimumNightsPerGroup", options.minimumNightsPerGroup, 1);
  const ordered = nights.toSorted((a, b) => a.start.at - b.start.at);

  const lateNights = new Set(
    workouts
      .filter((workout) => isLateWorkout(workout, options))
      .map((workout) => nightAfter(workout, ordered, options.maximumHoursToSleep)),
  );

  const late: number[] = [];
  const other: number[] = [];
  for (const night of ordered) {
    if (night.minutesAsleep !== null && !night.provisional) {
      (lateNights.has(night) ? late : other).push(night.minutesAsleep);
    }
  }

  const need = options.minimumNightsPerGroup;
  if (late.length < need || other.length < need) {
    return {
      status: "not-enough-data",
      afterLateWorkout: { nights: late.length },
      otherNights: { nights: other.length },
      need,
    };
  }
  const lateAverage = average(late);
  const otherAverage = average(other);
  return {
    status: "ok",
    afterLateWorkout: { nights: late.length, averageMinutes: lateAverage },
    otherNights: { nights: other.length, averageMinutes: otherAverage },
    differenceMinutes: lateAverage - otherAverage,
  };
}
