import type { DailyValue } from "tinh-toan";
import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { readStepWeek } from "#app/derive/step-week.ts";
import { createSample } from "#shared/sample.ts";

const read = (steps: readonly DailyValue[], bandSyncAt = createSample().bandSyncAt) =>
  readStepWeek(readHealth({ ...createSample(), steps, bandSyncAt }, 0));

test("draws the seven days up to today, with a gap for a day without a record", () => {
  const week = read([
    { date: "2026-12-18", value: 20_000 },
    { date: "2026-12-19", value: 4000 },
    { date: "2026-12-24", value: 8000 },
    { date: "2026-12-25", value: 2000 },
  ]);
  expect(week?.goal).toBe(1);
  expect(week?.bars.map(({ name }) => name)).toEqual(["T7", "CN", "T2", "T3", "T4", "T5", "Nay"]);
  expect(week?.bars.map(({ height }) => height)).toEqual([0.5, null, null, null, null, 1, 0.25]);
  expect(week?.bars[1]?.head).toBe("Chủ Nhật 20/12, chưa có số");
});

test("the average leaves out today, which is not over", () => {
  const week = read([
    { date: "2026-12-23", value: 6000 },
    { date: "2026-12-24", value: 8000 },
    { date: "2026-12-25", value: 100 },
  ]);
  expect(week?.summary.head).toBe("1 trên 3 ngày đủ 8.000 bước");
  expect(week?.summary.text).toContain("Trung bình 7.000 bước một ngày.");
  expect(read([{ date: "2026-12-25", value: 100 }])?.summary.text).not.toContain("Trung bình");
});

test("a day above the goal lowers the goal line instead of leaving the drawing", () => {
  const week = read([{ date: "2026-12-24", value: 16_000 }]);
  expect(week?.goal).toBe(0.5);
  expect(week?.bars[5]).toMatchObject({ height: 1, isEnough: true, text: "Đủ 8.000 bước." });
});

test("says what is left, for today and for a day that is over", () => {
  const week = read([
    { date: "2026-12-24", value: 7000 },
    { date: "2026-12-25", value: 7000 },
  ]);
  expect(week?.bars[5]?.text).toBe("Thiếu 1.000 bước.");
  expect(week?.bars[6]?.text).toBe("Thêm 1.000 nữa là đủ.");
});

test("a day the band has not finished sending is neither short nor in the average", () => {
  const steps = [
    { date: "2026-12-23", value: 6000 },
    { date: "2026-12-24", value: 5000 },
  ];
  const evening = read(steps, Date.parse("2026-12-24T18:00:00+07:00"));
  expect(evening?.bars[5]?.text).toBe("Vòng chưa gửi đủ số của ngày này.");
  expect(evening?.summary.text).toContain("Trung bình 6.000 bước");
  const midnight = read(steps, Date.parse("2026-12-25T00:00:00+07:00"));
  expect(midnight?.bars[5]?.text).toBe("Thiếu 3.000 bước.");
  expect(midnight?.summary.text).toContain("Trung bình 5.500 bước");
});

test("is left out when there is no step to draw", () => {
  expect(read([])).toBeNull();
  expect(read([{ date: "2026-12-25", value: 0 }])).toBeNull();
});
