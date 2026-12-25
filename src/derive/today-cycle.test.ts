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

test("does not call a period late when the length is only a guess", () => {
  const guessed = readCycleCard(health({ periodStarts: ["2026-11-10"] }));
  expect(guessed).toMatchObject({ title: "Ngày 46", note: "Chưa đủ số để đoán kỳ tới" });
});
