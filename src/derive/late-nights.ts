import {
  type LateWorkoutComparison,
  type LocalDate,
  compareLateWorkouts,
  localDate,
} from "tinh-toan";
import type { Health } from "#app/derive/health.ts";

export function followsLateWorkout({ snapshot, nightOn }: Health, date: LocalDate): boolean {
  const night = nightOn(date);
  if (!night || !snapshot.workouts) return false;
  const counted = { ...night, minutesAsleep: 0, provisional: false };
  return compareLateWorkouts([counted], snapshot.workouts).afterLateWorkout.nights === 1;
}

/** Nights before the first recorded workout are left out: whether they followed one is unknown. */
export function compareLateNights({ snapshot, nights }: Health): LateWorkoutComparison | null {
  const { workouts } = snapshot;
  if (!workouts || workouts.length === 0) return null;
  const first = workouts.reduce((a, b) => (a.start.at <= b.start.at ? a : b));
  const firstDate = localDate(first.start);
  return compareLateWorkouts(
    nights.filter(({ date }) => date > firstDate),
    workouts,
  );
}
