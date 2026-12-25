import { describe, expect, it } from "vitest";
import { compareLateWorkouts } from "./late-workouts.ts";
import { local, workout } from "./test-helpers.ts";
import { addDays } from "./time.ts";

const FIRST = "2026-12-01";
const nightOf = (index: number, minutesAsleep: number | null, provisional = false) => ({
  start: local(`${addDays(FIRST, index)}T23:30`),
  end: local(`${addDays(FIRST, index + 1)}T07:00`),
  minutesAsleep,
  provisional,
});
const run = (index: number, start = "19:30", end = "20:30", type = "RUNNING") =>
  workout(
    local(`${addDays(FIRST, index)}T${start}`),
    local(`${addDays(FIRST, index)}T${end}`),
    type,
  );
const range = (length: number) => Array.from({ length }, (_, index) => index);
/** Nights 0-4 follow the workouts under test; nights 5-9 are the comparison. */
const tenNights = range(10).map((index) => nightOf(index, index < 5 ? 400 : 430));

describe("compareLateWorkouts", () => {
  it("compares both averages and gives the counts", () => {
    expect(
      compareLateWorkouts(
        tenNights,
        range(5).map((index) => run(index)),
      ),
    ).toEqual({
      status: "ok",
      afterLateWorkout: { nights: 5, averageMinutes: 400 },
      otherNights: { nights: 5, averageMinutes: 430 },
      differenceMinutes: -30,
    });
  });

  it("gives counts and no averages when either group is too small", () => {
    const four = range(4).map((index) => run(index));
    const six = range(6).map((index) => run(index));
    const need = 5;
    expect(compareLateWorkouts(tenNights, four)).toEqual({
      status: "not-enough-data",
      afterLateWorkout: { nights: 4 },
      otherNights: { nights: 6 },
      need,
    });
    expect(compareLateWorkouts(tenNights, six)).toMatchObject({
      status: "not-enough-data",
      otherNights: { nights: 4 },
    });
    expect(compareLateWorkouts([], [])).toMatchObject({ status: "not-enough-data" });
  });

  it.each([
    ["ends before the evening", run(0, "17:00", "18:59")],
    ["is short", run(0, "20:00", "20:19")],
    ["is an automatically detected walk", run(0, "20:00", "21:00", "WALKING")],
  ])("does not count a workout that %s", (_, item) => {
    expect(compareLateWorkouts(tenNights, [item])).toMatchObject({
      afterLateWorkout: { nights: 0 },
    });
  });

  it("links a workout that ends after midnight to the sleep that follows it", () => {
    const lateNight = {
      ...nightOf(0, 300),
      start: local("2026-12-02T01:30"),
      end: local("2026-12-02T07:00"),
    };
    const pastMidnight = workout(local("2026-12-01T23:30"), local("2026-12-02T00:30"));
    const result = compareLateWorkouts([lateNight, ...tenNights.slice(5)], [pastMidnight], {
      minimumNightsPerGroup: 1,
    });
    expect(result).toMatchObject({ afterLateWorkout: { nights: 1, averageMinutes: 300 } });
  });

  it("does not link to the following night when the band was off", () => {
    expect(compareLateWorkouts(tenNights.slice(1), [run(0)])).toMatchObject({
      afterLateWorkout: { nights: 0 },
      otherNights: { nights: 9 },
    });
  });

  it("counts a night once after two workouts", () => {
    expect(compareLateWorkouts(tenNights, [run(0), run(0, "21:00", "21:40")])).toMatchObject({
      afterLateWorkout: { nights: 1 },
    });
  });

  it("leaves provisional and unknown nights out of both groups", () => {
    const nights = [nightOf(0, 400, true), nightOf(1, null), nightOf(2, 400), nightOf(3, null)];
    expect(compareLateWorkouts(nights, [run(0), run(1)])).toMatchObject({
      afterLateWorkout: { nights: 0 },
      otherNights: { nights: 1 },
    });
  });

  it("uses the local evening where the workout happened", () => {
    const abroad = workout(local("2026-12-01T19:30", -5), local("2026-12-01T20:30", -5));
    const night = {
      ...nightOf(0, 400),
      start: local("2026-12-01T23:00", -5),
      end: local("2026-12-02T07:00", -5),
    };
    expect(compareLateWorkouts([night], [abroad])).toMatchObject({
      afterLateWorkout: { nights: 1 },
    });
  });
});
