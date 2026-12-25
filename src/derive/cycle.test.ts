import type { LocalDate } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { expect, test } from "vitest";
import { bodyRows, temperatureCurve, usualBedtime } from "#app/derive/cycle-body.ts";
import { cycleView, phaseLabels, weekOf } from "#app/derive/cycle-view.ts";
import { cycleOn, periodAction, phasesOf, readCycle, usualLength } from "#app/derive/cycle.ts";
import { readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { SAMPLE_PERIOD_STARTS, createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const healthWith = (change: Partial<Snapshot> = {}) =>
  readHealth({ ...createSample(), ...change }, 0);
const startingAgo = (...daysAgo: number[]) =>
  healthWith({ periodStarts: daysAgo.map((days) => addDays(TODAY, -days)) });
const sentenceOn = (health: ReturnType<typeof healthWith>, date: LocalDate = TODAY) =>
  plainText(cycleView(health, date)?.sentence ?? []);
const dayIn = (health: ReturnType<typeof healthWith>, date: LocalDate) =>
  [-2, -1, 0, 1, 2, 3]
    .flatMap((offset) => weekOf(health, offset).days)
    .find((day) => day.date === date);

test("reads today's place in the sample cycle", () => {
  expect(readCycle(healthWith())).toEqual({
    start: "2026-12-07",
    day: 19,
    length: 28,
    isFirstGuess: false,
    nextStart: "2027-01-04",
    phase: "Trước kỳ",
    lateDays: 0,
  });
  expect(sentenceOn(healthWith())).toBe("Còn 10 ngày nữa tới kỳ, khoảng 4/1.");
});

test("has no cycle without a start, or with only a start that has not come yet", () => {
  for (const periodStarts of [[], ["2026-12-30"]]) {
    const health = healthWith({ periodStarts });
    expect(readCycle(health)).toBeNull();
    expect(cycleView(health, TODAY)).toBeNull();
    expect(weekOf(health, 0).days.every(({ phase, isMarked }) => !phase && !isMarked)).toBe(true);
  }
});

test("takes the middle of usable gaps and ignores missed or doubled logs", () => {
  expect(usualLength(["2026-01-01", "2026-01-31", "2026-03-31", "2026-04-26"])).toBe(28);
  expect(usualLength(["2026-01-01", "2026-03-31", "2026-04-05"])).toBeNull();
  expect(usualLength(["2026-01-01", "2026-01-19"])).toBe(18);
  expect(usualLength(["2026-01-01", "2026-02-15"])).toBe(45);
});

test("guesses 28 days from one start and says so", () => {
  const health = startingAgo(8);
  expect(readCycle(health)).toMatchObject({ day: 9, length: 28, isFirstGuess: true });
  expect(cycleView(health, TODAY)?.guess).toContain("tạm đoán chu kỳ 28 ngày");
  expect(cycleView(healthWith(), TODAY)?.guess).toBeNull();
});

const spans = (length: number) => phasesOf(length).map(({ first, last }) => [first, last]);

test("places ovulation 14 days before the next start for any length", () => {
  expect(spans(28)).toEqual([
    [1, 5],
    [6, 12],
    [13, 16],
    [17, 28],
  ]);
  expect(spans(35)).toEqual([
    [1, 5],
    [6, 19],
    [20, 23],
    [24, 35],
  ]);
  expect(spans(18)).toEqual([
    [1, 5],
    [6, 5],
    [6, 6],
    [7, 18],
  ]);
  expect(cycleOn(healthWith(), TODAY)?.ovulation).toBe("2026-12-21");
});

test("counts late days only after the expected day", () => {
  expect(sentenceOn(startingAgo(28))).toBe("Kỳ mới khoảng hôm nay, thường kéo dài 5 ngày.");
  expect(readCycle(startingAgo(28))?.lateDays).toBe(0);
  expect(sentenceOn(startingAgo(57, 29))).toBe("Trễ 1 ngày so với mọi khi.");
  expect(readCycle(startingAgo(33))).toMatchObject({ lateDays: 5, phase: "Trước kỳ" });
});

test("never calls a period late when the length is only a guess", () => {
  for (const health of [startingAgo(29), startingAgo(145, 95, 45)]) {
    const day = readCycle(health)?.day;
    expect(sentenceOn(health)).toBe(`Ngày ${day} từ kỳ gần nhất.`);
    expect(cycleView(health, TODAY)?.guess).toContain("tạm đoán chu kỳ 28 ngày");
    expect(sentenceOn(health, "2026-12-28")).toBe("Chưa đủ số để đoán ngày này.");
  }
});

test("stops guessing coming days while the period is late", () => {
  const late = startingAgo(58, 30);
  expect(dayIn(late, "2026-12-28")).toMatchObject({ phase: null, isMarked: false });
  expect(sentenceOn(late, "2026-12-28")).toContain("đang trễ");
  expect(dayIn(startingAgo(28), "2026-12-26")?.phase).toBe("period");
});

test("marks the estimates in the coming weeks", () => {
  const health = healthWith();
  expect(dayIn(health, "2026-12-21")).toMatchObject({ isMarked: true, phase: "ovulation" });
  expect(dayIn(health, "2027-01-04")).toMatchObject({
    isMarked: true,
    isFuture: true,
    label: "4/1, ước tính vào kỳ",
  });
  expect(sentenceOn(health, "2027-01-04")).toBe("Kỳ mới khoảng 4/1, thường kéo dài 5 ngày.");
  expect(sentenceOn(health, "2026-12-21")).toBe("Rụng trứng ước tính 21/12, kỳ sau 4/1.");
  expect(sentenceOn(health, "2026-12-09")).toBe("Ngày 3 của kỳ kinh, thường hết vào 11/12.");
});

test("uses the logged next start for a finished cycle", () => {
  expect(sentenceOn(healthWith(), "2026-12-02")).toBe("Còn 5 ngày nữa tới kỳ, vào 7/12.");
  expect(dayIn(healthWith(), "2026-12-07")).toMatchObject({ isMarked: false });
});

const CLOSE = ["2026-10-16", "2026-11-13", "2026-12-11", "2026-12-22"];

test.each([
  { gap: "too close", periodStarts: CLOSE, start: "2026-12-11", days: 11 },
  {
    gap: "too far apart",
    periodStarts: ["2026-10-05", "2026-11-02", "2026-12-25"],
    start: "2026-11-02",
    days: 53,
  },
])("estimates no ovulation between starts $gap", ({ periodStarts, start, days }) => {
  const health = healthWith({ periodStarts });
  for (const date of Array.from({ length: days }, (_, index) => addDays(start, index))) {
    const cycle = cycleOn(health, date);
    expect(cycle?.ovulation).toBeNull();
    expect(cycle?.phase?.id).toBe(date < addDays(start, 5) ? "period" : undefined);
    expect(cycleView(health, date)?.curve).toBeNull();
    expect(sentenceOn(health, date)).not.toContain("Rụng trứng");
  }
});

test("explains a missing curve and shows today's advice for a day without a phase", () => {
  const health = healthWith({ periodStarts: CLOSE });
  expect(cycleView(health, "2026-12-18")).toMatchObject({
    curveGap: "Hai kỳ này cách nhau 11 ngày nên app không đoán ngày rụng trứng.",
    adviceTitle: "Hôm nay hợp với",
  });
  expect(sentenceOn(health, "2026-12-18")).toBe("Còn 4 ngày nữa tới kỳ, vào 22/12.");
  expect(dayIn(health, "2026-12-18")).toMatchObject({ phase: null, label: "18/12" });
  expect(cycleView(health, TODAY)).toMatchObject({ curveGap: null, curve: { nextDate: "19/1" } });
});

test("says when a day lies before the first logged start", () => {
  expect(sentenceOn(startingAgo(3), "2026-12-15")).toBe("Chưa ghi kỳ nào trước ngày 15/12.");
});

const facts = (periodStarts: readonly LocalDate[], source: Snapshot["source"] = "real") => ({
  source,
  periodStarts,
  today: TODAY,
  builtIn: SAMPLE_PERIOD_STARTS,
});

test("logs today or an earlier day, never a coming one", () => {
  expect(periodAction(facts([]), TODAY)).toEqual({ kind: "log", label: "Kỳ bắt đầu hôm nay" });
  expect(periodAction(facts([]), "2026-12-20").kind).toBe("log");
  expect(periodAction(facts([]), "2026-12-26").kind).toBe("none");
});

test("refuses a start within 10 days of another on either side", () => {
  const near = facts(["2026-12-10"]);
  expect(periodAction(near, "2026-12-20")).toMatchObject({ kind: "none" });
  expect(periodAction(near, "2026-12-21").kind).toBe("log");
  expect(periodAction(near, "2026-11-30").kind).toBe("none");
  expect(periodAction(near, "2026-11-29").kind).toBe("log");
});

test("removes logged starts but not the ones built into the sample", () => {
  const starts = [...SAMPLE_PERIOD_STARTS, TODAY];
  expect(periodAction(facts(starts, "sample"), TODAY).kind).toBe("remove");
  expect(periodAction(facts(starts, "sample"), "2026-12-07").kind).toBe("none");
  expect(periodAction(facts(starts), "2026-12-07").kind).toBe("remove");
});

const temperatures = (starts: readonly LocalDate[], days: number) =>
  starts.flatMap((start) =>
    Array.from({ length: days }, (_, index) => ({
      date: addDays(start, index),
      value: index < 14 ? 33.9 : 34.2,
    })),
  );
const withTemperature = (days: number, periodStarts = ["2026-11-09", "2026-12-07"]) =>
  healthWith({
    periodStarts,
    daily: { ...createSample().daily, sleepTemperature: temperatures(["2026-11-09"], days) },
  });

test("draws the curve only after one finished cycle with 20 nights", () => {
  expect(temperatureCurve(withTemperature(19), 28)).toBeNull();
  const curve = temperatureCurve(withTemperature(20), 28);
  expect(curve).toHaveLength(28);
  expect(curve?.every(Number.isFinite)).toBe(true);
  expect(temperatureCurve(withTemperature(28, ["2026-11-09"]), 28)).toBeNull();
});

test("fits the curve to the cycle length and keeps a flat one inside the drawing", () => {
  expect(temperatureCurve(healthWith(), 33)).toHaveLength(33);
  const sleepTemperature = temperatures(["2026-11-09"], 28).map(({ date }) => ({
    date,
    value: 34,
  }));
  const flat = healthWith({ daily: { ...createSample().daily, sleepTemperature } });
  const heights = cycleView(flat, TODAY)?.curve?.heights ?? [];
  expect(new Set(heights.map((height) => Math.round(height)))).toEqual(new Set([65]));
});

test("keeps phase names apart and on screen for every length", () => {
  const halfWidths = { period: 25, after: 23, ovulation: 37.5, before: 31 };
  for (let length = 18; length <= 45; length += 1) {
    const edges = phaseLabels(length).map(({ id, at }) => ({
      left: at * 360 - halfWidths[id],
      right: at * 360 + halfWidths[id],
    }));
    expect(edges[0]?.left).toBeGreaterThanOrEqual(0);
    expect(edges.at(-1)?.right).toBeLessThanOrEqual(360);
    for (const [index, edge] of edges.entries()) {
      expect(edge.left).toBeGreaterThan(edges[index - 1]?.right ?? -1);
    }
  }
  expect(phaseLabels(28)).toHaveLength(4);
  expect(phaseLabels(22).map(({ id }) => id)).toEqual(["period", "ovulation", "before"]);
});

test("compares each phase with the rest of finished cycles", () => {
  const health = healthWith();
  expect(bodyRows(health, "period")).toMatchInlineSnapshot(`
    [
      {
        "name": "Đi bộ",
        "value": "ít hơn 1.600 bước",
      },
      {
        "name": "Giấc ngủ",
        "value": "như mọi khi",
      },
      {
        "name": "Tim nghỉ",
        "value": "như mọi khi",
      },
    ]
  `);
  expect(bodyRows(health, "after")).toMatchInlineSnapshot(`
    [
      {
        "name": "Giấc ngủ",
        "value": "như mọi khi",
      },
      {
        "name": "Tim nghỉ",
        "value": "như mọi khi",
      },
      {
        "name": "Nhiệt độ da",
        "value": "mát hơn 0,2 °C",
      },
    ]
  `);
  expect(bodyRows(health, "ovulation")).toMatchInlineSnapshot(`
    [
      {
        "name": "Nhiệt độ da",
        "value": "bắt đầu ấm lên",
      },
      {
        "name": "Giấc ngủ",
        "value": "nhiều hơn 14\u00a0phút",
      },
      {
        "name": "Tim nghỉ",
        "value": "như mọi khi",
      },
    ]
  `);
  expect(bodyRows(health, "before")).toMatchInlineSnapshot(`
    [
      {
        "name": "Giấc ngủ",
        "value": "ít hơn 19\u00a0phút",
      },
      {
        "name": "Tim nghỉ",
        "value": "cao hơn 1 nhịp",
      },
      {
        "name": "Nhiệt độ da",
        "value": "ấm hơn 0,3 °C",
      },
    ]
  `);
});

test("needs two finished cycles, and leaves out a measure without data", () => {
  expect(bodyRows(startingAgo(46, 18), "before")).toEqual([]);
  const daily = { ...createSample().daily, sleepTemperature: [] };
  const names = bodyRows(healthWith({ daily }), "before").map(({ name }) => name);
  expect(names).toEqual(["Giấc ngủ", "Tim nghỉ"]);
});

test("reads the usual bedtime across midnight, or nothing with too few nights", () => {
  expect(usualBedtime(healthWith())).toMatchInlineSnapshot(`"23:30"`);
  expect(usualBedtime(healthWith({ sleep: createSample().sleep.slice(-4) }))).toBeNull();
});
