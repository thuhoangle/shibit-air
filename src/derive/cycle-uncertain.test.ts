import { addDays } from "tinh-toan/time.ts";
import { expect, test } from "vitest";
import { readLateCycle } from "#app/derive/cycle-late.ts";
import { readCycleRange } from "#app/derive/cycle-range.ts";
import { logWeekOf } from "#app/derive/cycle-view.ts";
import { readCycle } from "#app/derive/cycle.ts";
import { readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const sample = createSample();

/** Finished cycles of these lengths, then an open one on this day. */
function healthOn(day: number, lengths: readonly number[], change: Partial<Snapshot> = {}) {
  const periodStarts = [addDays(TODAY, 1 - day)];
  for (const length of lengths.toReversed()) {
    periodStarts.unshift(addDays(periodStarts[0] ?? TODAY, -length));
  }
  return readHealth({ ...sample, ...change, periodStarts }, 0);
}

const lateOn = (...args: Parameters<typeof healthOn>) => {
  const health = healthOn(...args);
  return readLateCycle(health, readCycle(health));
};
const rangeOn = (day: number, lengths: readonly number[]) =>
  readCycleRange(readCycle(healthOn(day, lengths)));

test("is late from the day after the expected one, and stops estimating", () => {
  expect(lateOn(29, [28, 28, 28])).toBeNull();
  const late = lateOn(32, [28, 28, 28]);
  expect(plainText(late?.sentence ?? [])).toBe("Kỳ này trễ 3 ngày so với ngày dự đoán 22/12.");
  expect(late?.dueLabel).toBe("Dự đoán 22/12");
  expect(late?.wait.note).toContain("Trễ vài ngày là chuyện thường gặp.");
});

test("a first guess of the length is never late", () => {
  expect(lateOn(40, [])).toBeNull();
});

test("after a week it also thinks of a forgotten entry", () => {
  expect(lateOn(36, [28, 28])?.wait.note).toContain("Trễ vài ngày");
  expect(lateOn(37, [28, 28])?.wait.note).toContain("quên ghi một kỳ");
});

const withTemperatures = (keep: (date: string) => boolean): Partial<Snapshot> => {
  const { daily } = sample;
  const sleepTemperature = daily.sleepTemperature.filter(({ date }) => keep(date));
  return { daily: { ...daily, sleepTemperature } };
};

test("draws the temperatures of this cycle from its start until today", () => {
  const curve = lateOn(32, [28, 28])?.curve;
  expect(curve?.points).toHaveLength(32);
  expect(curve?.points[0]?.[0]).toBe(24);
  expect(curve?.today?.[0]).toBe(366);
});

test("does not draw a temperature that is missing", () => {
  const untilYesterday = withTemperatures((date) => date < TODAY);
  expect(lateOn(32, [28, 28], untilYesterday)?.curve?.today).toBeNull();
  expect(
    lateOn(
      32,
      [28, 28],
      withTemperatures(() => false),
    )?.curve,
  ).toBeNull();
});

test("cycles more than 7 days apart give a range instead of a day", () => {
  expect(rangeOn(19, [25, 28, 32])).toBeNull();
  const range = rangeOn(19, [24, 26, 28, 30, 35, 41]);
  expect(plainText(range?.sentence ?? [])).toBe(
    "Kỳ tới khoảng từ 31/12 đến 17/1. Chưa đoán được đúng ngày.",
  );
  expect(range?.why.note).toContain("Sáu chu kỳ gần đây dài ngắn không đều, từ 24 đến 41 ngày.");
  expect(range?.strip.dots).toHaveLength(6);
  expect(range?.adviceOff).not.toBeNull();
});

const wordsOn = (day: number) => {
  const range = rangeOn(day, [24, 26, 41]);
  return [plainText(range?.sentence ?? []), range?.strip.label];
};

test("never says that the next period starts on a date already past", () => {
  expect(wordsOn(25)).toEqual([
    "Kỳ tới khoảng từ 25/12 đến 11/1. Chưa đoán được đúng ngày.",
    "Kỳ gần nhất bắt đầu 1/12. Kỳ tới có thể bắt đầu từ 25/12 đến 11/1.",
  ]);
  expect(wordsOn(26)).toEqual([
    "Kỳ tới khoảng từ nay đến 10/1. Chưa đoán được đúng ngày.",
    "Kỳ gần nhất bắt đầu 30/11. Kỳ tới có thể bắt đầu từ nay đến 10/1.",
  ]);
  expect(wordsOn(42)).toEqual([
    "Kỳ tới có thể bắt đầu hôm nay. Chưa đoán được đúng ngày.",
    "Kỳ gần nhất bắt đầu 14/11. Kỳ tới có thể bắt đầu hôm nay.",
  ]);
});

test("draws one dot for each cycle, also for equal lengths", () => {
  const dots = rangeOn(19, [24, 41, 41, 41, 41, 41])?.strip.dots ?? [];
  expect(new Set(dots.map(String)).size).toBe(6);
  expect(dots.every(([, y]) => y >= 50 && y <= 94)).toBe(true);
});

test("names today under the strip only where it does not touch a date", () => {
  const days = [1, 5, 19, 23, 30];
  expect(days.map((day) => rangeOn(day, [24, 26, 41])?.strip.isTodayNamed)).toEqual([
    false,
    false,
    true,
    false,
    false,
  ]);
});

test("the period itself is known, so its advice stays", () => {
  const range = rangeOn(2, [24, 26, 41]);
  expect(plainText(range?.sentence ?? [])).toBe("Ngày 2 của kỳ kinh, thường hết vào 28/12.");
  expect(range?.adviceOff).toBeNull();
});

test("uneven cycles are late only after the longest one", () => {
  expect(lateOn(42, [24, 26, 41])).toBeNull();
  expect(rangeOn(42, [24, 26, 41])).not.toBeNull();
  const late = lateOn(44, [24, 26, 41]);
  expect(plainText(late?.sentence ?? [])).toBe("Kỳ này trễ 2 ngày so với ngày muộn nhất 23/12.");
  expect(late?.wait.note).not.toContain("rụng trứng");
});

test("the logging week names days without any estimate and closes the coming ones", () => {
  const labels = logWeekOf(healthOn(32, [28, 28]), 0).map(({ label }) => label);
  expect(labels.slice(3)).toEqual([
    "Ngày 24/12",
    "Ngày 25/12",
    "Ngày 26/12, chưa tới",
    "Ngày 27/12, chưa tới",
  ]);
});
