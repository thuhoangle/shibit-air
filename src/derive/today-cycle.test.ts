import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { readCycleCard } from "#app/derive/today-cycle.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const health = (change: Partial<Snapshot> = {}) => readHealth({ ...sample, ...change }, 0);

test("marks the cycle day, stops at the end when late, and asks for a first entry", () => {
  expect(readCycleCard(health())).toMatchObject({ title: "Ngày 19", note: "Kỳ tới khoảng 4/1" });
  const late = readCycleCard(health({ periodStarts: ["2026-10-29", "2026-11-23"] }));
  expect(late.note).toBe("Trễ 7 ngày so với mọi khi");
  expect(late.mark?.[0]).toBe(150);
  expect(readCycleCard(health({ periodStarts: [] })).mark).toBeNull();
});

test("gives a range of days, and no place on the wave, when the cycles differ a lot", () => {
  const periodStarts = ["2026-08-29", "2026-09-22", "2026-11-02", "2026-12-07"];
  expect(readCycleCard(health({ periodStarts }))).toEqual({
    title: "Ngày 19",
    note: "Kỳ tới 31/12 đến 17/1",
    isEmpty: false,
    mark: null,
  });
});

const noteWith = (...periodStarts: Snapshot["periodStarts"]) =>
  readCycleCard(health({ periodStarts })).note;

test("counts a range of days from today once its first day has passed", () => {
  expect(noteWith("2026-08-31", "2026-09-24", "2026-10-20", "2026-11-30")).toBe(
    "Kỳ tới từ nay đến 10/1",
  );
  expect(noteWith("2026-08-15", "2026-09-08", "2026-10-04", "2026-11-14")).toBe(
    "Kỳ tới có thể là hôm nay",
  );
  expect(noteWith("2026-08-14", "2026-09-07", "2026-10-03", "2026-11-13")).toBe(
    "Trễ 1 ngày so với mọi khi",
  );
});

test("does not call a period late when the length is only a guess", () => {
  const guessed = readCycleCard(health({ periodStarts: ["2026-11-10"] }));
  expect(guessed).toMatchObject({ title: "Ngày 46", note: "Chưa đủ số để đoán kỳ tới" });
});
