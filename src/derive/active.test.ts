import { addDays } from "tinh-toan/time.ts";
import { expect, test } from "vitest";
import { readActiveWeek, readLateWorkouts, readWorkoutWeek } from "#app/derive/active.ts";
import { readHealth } from "#app/derive/health.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot, WorkoutRecord } from "#shared/snapshot.ts";
import { wholeNights } from "#app/test/whole-nights.ts";

const TODAY = "2026-12-25";
const DAY_MS = 86_400_000;
const sample = createSample();
const health = (change: Partial<Snapshot> = {}) => readHealth({ ...sample, ...change }, 0);

test("adds up seven days against 150 minutes", () => {
  const week = readActiveWeek(health());
  expect(week).toMatchObject({ total: 143, title: "Còn 7\u00a0phút là đủ tuần này" });
  expect(week?.days.map(({ name }) => name)).toEqual(["T7", "CN", "T2", "T3", "T4", "T5", "Nay"]);
});

test("keeps a missing day apart from a day with zero minutes", () => {
  const week = readActiveWeek(health({ activeMinutes: sample.activeMinutes?.slice(0, -1) ?? [] }));
  expect(week?.days.at(-1)?.minutes).toBeNull();
  expect(week?.days[2]?.minutes).toBe(0);
  expect(week?.note).toBe("125 trên 150 phút vận động. Có 1 ngày chưa có số.");
});

test("has no active week without any record, and says when the goal is met", () => {
  expect(readActiveWeek(health({ activeMinutes: null }))).toBeNull();
  expect(readActiveWeek(health({ activeMinutes: [] }))).toBeNull();
  const done = readActiveWeek(health({ activeMinutes: [{ date: TODAY, value: 150 }] }));
  expect(done?.title).toBe("Tuần này vận động đủ rồi");
  const busy = readActiveWeek(health({ activeMinutes: [{ date: TODAY, value: 1490 }] }));
  expect(busy?.note).toBe("1.490 trên 150 phút vận động. Có 6 ngày chưa có số.");
});

test("lists this calendar week's workouts, newest first", () => {
  const week = readWorkoutWeek(health());
  expect(week?.title).toBe("Hai buổi tập tuần này");
  expect(week?.rows).toMatchObject([
    { name: "Chạy bộ", when: "Thứ Năm, 20:40", distance: "5,2 km", duration: "34\u00a0phút" },
    { name: "Đạp xe", when: "Thứ Ba, 17:30", distance: "9,8 km", duration: "28\u00a0phút" },
  ]);
});

function workoutOn(date: string, change: Partial<WorkoutRecord> = {}): WorkoutRecord {
  const base = sample.workouts?.at(-1);
  if (!base) throw new Error("the sample has no workouts");
  const shift = Date.parse(date) - Date.parse("2026-12-24");
  const move = (stamp: WorkoutRecord["start"]) => ({ ...stamp, at: stamp.at + shift });
  return { ...base, id: date, start: move(base.start), end: move(base.end), ...change };
}

test("names unknown types and leaves out an unknown distance", () => {
  const workouts = [
    workoutOn("2026-12-21", { type: "SOMETHING_NEW", distanceMeters: null }),
    workoutOn("2026-12-20"),
  ];
  expect(readWorkoutWeek(health({ workouts }))?.rows).toMatchObject([
    { name: "Buổi tập", icon: "other", distance: null },
  ]);
  expect(readWorkoutWeek(health({ workouts: [] }))?.title).toContain("chưa có buổi tập nào");
  expect(readWorkoutWeek(health({ workouts: null }))).toBeNull();
});

test("hides the late workout comparison until both groups have five nights", () => {
  expect(readLateWorkouts(health())).toBeNull();
  expect(readLateWorkouts(health({ workouts: null }))).toBeNull();
});

test("words the late workout comparison by its direction and size", () => {
  const lateDays = Array.from({ length: 6 }, (_, index) => addDays("2026-12-10", index * 2));
  const wordingFor = (minutesAfterLate: number) => {
    const nightsAfter = new Set(lateDays.map((date) => addDays(date, 1)));
    const sleep = wholeNights(sample.sleep).map((session) => {
      const date = new Date(session.end.at + 7 * 3_600_000).toISOString().slice(0, 10);
      return { ...session, minutesAsleep: nightsAfter.has(date) ? minutesAfterLate : 420 };
    });
    return readLateWorkouts(health({ sleep, workouts: lateDays.map((date) => workoutOn(date)) }));
  };
  expect(wordingFor(380)).toEqual({
    title: "Tập muộn thì ngủ ít hơn",
    note: "Sau 19:00, đêm đó bạn ngủ ít hơn 40\u00a0phút.",
  });
  expect(wordingFor(450)?.title).toBe("Tập muộn thì ngủ nhiều hơn");
  expect(wordingFor(415)?.title).toBe("Tập muộn, vẫn ngủ như mọi khi");
});

test("does not count nights from before the first known workout", () => {
  const late = Array.from({ length: 5 }, (_, index) =>
    workoutOn(new Date(Date.parse("2026-12-20") + index * DAY_MS).toISOString().slice(0, 10)),
  );
  expect(readLateWorkouts(health({ workouts: late }))).toBeNull();
});

const distanceOf = (distanceMeters: number) =>
  readWorkoutWeek(health({ workouts: [workoutOn("2026-12-21", { distanceMeters })] }))?.rows[0]
    ?.distance;

test("shows no distance when it would round to 0 km", () => {
  expect(distanceOf(40)).toBeNull();
  expect(distanceOf(60)).toBe("0,1 km");
});
