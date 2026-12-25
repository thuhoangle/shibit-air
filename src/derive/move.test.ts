import { expect, test } from "vitest";
import { type Health, readHealth } from "#app/derive/health.ts";
import { readSteps } from "#app/derive/move.ts";
import { plainText } from "#app/derive/sentence.ts";
import { STEP_GOAL } from "#app/derive/today.ts";
import { createSample } from "#shared/sample.ts";
import type { HourlySteps, Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const HOUR_MS = 3_600_000;
const sample = createSample();
const NOW = sample.sampleNow ?? 0;
const health = (change: Partial<Snapshot> = {}): Health => readHealth({ ...sample, ...change }, 0);
const past = (sample.hourlySteps ?? []).filter(({ date }) => date < TODAY);

function day(steps: Record<number, number>, lastHour: number, before = past): HourlySteps[] {
  const hours = Array.from({ length: 24 }, (_, hour) =>
    hour > lastHour ? null : (steps[hour] ?? 0),
  );
  return [...before, { date: TODAY, hours }];
}
const syncedAt = (hour: number): Partial<Snapshot> => ({
  healthConnection: { status: "ok", lastSyncAt: NOW + (hour - 14.2) * HOUR_MS },
});
const says = (change: Partial<Snapshot>) => plainText(readSteps(health(change)).sentence);

test("counts today and what is left to the goal", () => {
  const steps = readSteps(health());
  expect(plainText(steps.sentence)).toBe(
    "Bạn đi 4.212 bước. Thêm 3.788 nữa là đủ, chừng 38\u00a0phút đi bộ.",
  );
  expect(steps.asOf).toBe("Đến 14:12");
  expect(steps.chart?.summary.head).toBe("Chậm hơn mọi khi 688 bước");
});

test("compares with the usual count at the same minute, not at the end of the hour", () => {
  const usual = Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-${18 + index}`,
    hours: Array.from({ length: 24 }, () => 600),
  }));
  const at = (steps: number) =>
    readSteps(health({ hourlySteps: day({ 13: steps }, 14, usual), ...syncedAt(14.5) })).chart
      ?.summary.head;
  expect(at(8700)).toBe("Đúng nhịp mọi khi");
  expect(at(8000)).toBe("Chậm hơn mọi khi 700 bước");
  expect(at(9700)).toBe("Nhanh hơn mọi khi 1.000 bước");
});

test("needs seven earlier days before it names a usual pace", () => {
  const chart = readSteps(health({ hourlySteps: day({ 9: 500 }, 10, past.slice(-6)) })).chart;
  expect(chart?.usual).toBeNull();
  expect(chart?.summary.text).toContain("Cần 7 ngày, mới có 6");
});

test("does not count days without any step as usual days", () => {
  const unworn = past.slice(-7).map((entry, index) => ({
    ...entry,
    hours: index === 0 ? Array.from({ length: 24 }, () => 0) : entry.hours,
  }));
  expect(readSteps(health({ hourlySteps: day({ 9: 500 }, 10, unworn) })).chart?.usual).toBeNull();
});

test("tells no steps yet, goal reached and no record apart", () => {
  expect(says({ hourlySteps: day({}, 8) })).toContain("chưa có bước nào");
  expect(says({ hourlySteps: day({ 9: STEP_GOAL }, 10) })).toBe(
    "Bạn đi 8.000 bước, đủ cho hôm nay rồi.",
  );
  const missing = { hourlySteps: past, steps: sample.steps.slice(0, -1) };
  expect(says(missing)).toBe("Chưa có số bước hôm nay.");
  expect(readSteps(health(missing))).toMatchObject({ chart: null, asOf: null });
  expect(readSteps(health(missing)).note).toContain("Google Health");
});

test("uses the daily total and says so when there are no hourly steps", () => {
  const steps = readSteps(health({ hourlySteps: null }));
  expect(plainText(steps.sentence)).toContain("4.212 bước");
  expect(steps.chart).toBeNull();
  expect(steps.note).toContain("theo từng giờ");
});

test("keeps every point inside the drawing on a very active or very late day", () => {
  const chart = readSteps(
    health({ hourlySteps: day({ 3: 900, 9: 15_000, 23: 400 }, 23), ...syncedAt(23.5) }),
  ).chart;
  expect(chart).toMatchObject({ from: 360, to: 1440, top: 16_300 });
  expect(chart?.trail[0]).toEqual({ minute: 360, steps: 900 });
  expect(chart?.trail.at(-1)).toEqual({ minute: 1410, steps: 16_300 });
});

test("starts the chart earlier when the day has not reached six", () => {
  const chart = readSteps(health({ hourlySteps: day({ 0: 80 }, 0), ...syncedAt(0.5) })).chart;
  expect(chart).toMatchObject({ from: 0, to: 1320 });
  expect(chart?.hours).toHaveLength(1);
});

test("stops at the last recorded hour when the sync is much later", () => {
  const chart = readSteps(health({ hourlySteps: day({ 9: 500 }, 9) })).chart;
  expect(chart?.trail.at(-1)?.minute).toBe(600);
});

test("describes a chosen hour, with a missing hour kept apart from zero", () => {
  const hours = Array.from({ length: 24 }, (_, hour) =>
    hour > 13 || hour === 8 ? null : hour * 10,
  );
  const chart = readSteps(health({ hourlySteps: [...past, { date: TODAY, hours }] })).chart;
  const at = (hour: number) => chart?.hours.find((entry) => entry.hour === hour);
  expect(at(7)).toMatchObject({ head: "7:00, đi 70 bước", text: "Tới 8:00 được 280 bước." });
  expect(at(8)?.head).toBe("8:00, chưa có số");
  expect(at(13)?.text).toBe("Tới 14:12 được 830 bước.");
});

test("leaves days with unrecorded hours out of the usual pace", () => {
  const usual = Array.from({ length: 14 }, (_, index) => ({
    date: `2026-12-${11 + index}`,
    hours: Array.from({ length: 24 }, (_unused, hour) => {
      if (index % 2 === 0 && hour >= 10) return null;
      return hour >= 8 && hour < 20 ? 500 : 0;
    }),
  }));
  const today = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [8 + index, 400]));
  const read = (before: HourlySteps[]) =>
    readSteps(health({ hourlySteps: day(today, 17, before), ...syncedAt(18) })).chart?.summary;
  expect(read(usual)?.head).toBe("Chậm hơn mọi khi 1.000 bước");
  expect(read(usual.slice(2))?.text).toContain("Cần 7 ngày, mới có 6");
});
