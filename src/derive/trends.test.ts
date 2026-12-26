import type { DailyValue } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { describe, expect, test } from "vitest";
import { readAlerts } from "#app/derive/alerts.ts";
import { type Health, readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import {
  TREND_METRICS,
  type TrendMetric,
  readCycleNote,
  readLateNights,
  linePath,
  readTrend,
  toTrendMetric,
  trendSearch,
} from "#app/derive/trends.ts";
import { compareVital } from "#app/derive/vitals.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";
import { wholeNights } from "#app/test/whole-nights.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const health = (change: Partial<Snapshot> = {}): Health => readHealth({ ...sample, ...change }, 0);
const withHrv = (hrv: readonly DailyValue[]) => health({ daily: { ...sample.daily, hrv } });
const sentence = (from: Health, metric: TrendMetric) => plainText(readTrend(from, metric).sentence);

/** `values` end today, oldest first; null leaves that night out. */
function lastNights(values: readonly (number | null)[]): DailyValue[] {
  return values.flatMap((value, index) =>
    value === null ? [] : [{ date: addDays(TODAY, index - values.length + 1), value }],
  );
}

describe("the sample", () => {
  test.each([
    ["hrv", "HRV thường 45 ms, hai tuần giữ đều. Đêm qua 38 ms, dưới mức quen.", "42–52 ms"],
    [
      "resting",
      "Tim nghỉ thường 59 bpm, hai tuần giữ đều. Đêm qua 61 bpm, trên mức quen.",
      "55–60 bpm",
    ],
    [
      "duration",
      "Thường ngủ 6\u00a0giờ 42\u00a0phút. Đêm qua 6\u00a0giờ 15\u00a0phút, dưới mức quen.",
      "6\u00a0giờ 30\u00a0phút–7\u00a0giờ 20\u00a0phút",
    ],
  ] as const)("%s", (metric, words, band) => {
    expect(sentence(health(), metric)).toBe(words);
    expect(readTrend(health(), metric).chart?.band?.text).toBe(band);
  });

  test("marks the nights that followed a late workout", () => {
    const nights = readTrend(health(), "hrv").chart?.nights ?? [];
    const late = nights.filter(({ label }) => label.endsWith("tập muộn"));
    expect(late.map(({ date }) => date.slice(-2))).toEqual(["14", "18", "21", "25"]);
    expect(late[0]?.label).toBe("Thứ Hai 14/12, 40 ms, tập muộn");
  });
});

function headlineAfter(count: number, last: number): string | undefined {
  const values = [...Array<number>(count - 1).fill(45), last];
  return readTrend(withHrv(lastNights(values)), "hrv").chart?.headline;
}

describe("each night is judged against the nights before it", () => {
  test.each([
    ["resting", "restingHeartRate"],
    ["hrv", "hrv"],
  ] as const)("%s agrees with the comparison the alerts use", (metric, measure) => {
    const from = health();
    const nights = readTrend(from, metric).chart?.nights ?? [];
    const expected = nights.filter(({ date }) => {
      const comparison = compareVital(from, measure, date);
      return comparison.status === "ok" && comparison.position !== "within";
    });
    expect(nights.filter(({ outside }) => outside)).toEqual(expected);
  });

  test("the night an alert cites as the previous time is outside here too", () => {
    const nights = readTrend(health(), "resting").chart?.nights ?? [];
    expect(readAlerts(health())[0]?.why).toContain("Lần trước là 21/12");
    expect(nights.find(({ date }) => date === "2026-12-21")).toMatchObject({
      outside: true,
      spoken: "Thứ Hai 21/12, 60 bpm, tập muộn, trên mức quen",
    });
  });

  test("the headline counts only nights that had enough nights before them", () => {
    expect(headlineAfter(20, 45)).toBe("Không đêm nào trong 6 đêm so được nằm ngoài mức quen");
    expect(headlineAfter(20, 30)).toBe("1 trên 6 đêm so được nằm ngoài mức quen");
    expect(headlineAfter(40, 45)).toBe("Không đêm nào nằm ngoài mức quen");
  });

  test("says so when only a provisional night has enough nights before it", () => {
    const sleep = wholeNights(sample.sleep)
      .slice(-15)
      .map((night) => (night.id === `mau-${TODAY}` ? { ...night, processed: false } : night));
    const chart = readTrend(health({ sleep }), "duration").chart;
    expect(chart?.headline).toBe("Chưa có đêm nào so được với mức quen");
  });
});

describe("missing nights", () => {
  test("today without a value ends the window yesterday and says so", () => {
    const view = readTrend(withHrv(sample.daily.hrv.slice(0, -1)), "hrv");
    expect(plainText(view.sentence)).toContain("Đêm gần nhất 45 ms");
    expect(view.chart?.nights).toHaveLength(14);
    expect(view.chart?.nights.at(-1)?.date).toBe("2026-12-24");
  });

  test("an older last night is named by its date", () => {
    const view = withHrv(sample.daily.hrv.slice(0, -4));
    expect(sentence(view, "hrv")).toContain("Đêm gần nhất, sáng 21/12, 41 ms");
  });

  test("a gap breaks the line and keeps the other nights in place", () => {
    const full = readTrend(health(), "hrv").chart;
    const withGap = sample.daily.hrv.filter(({ date }) => date !== "2026-12-20");
    const chart = readTrend(withHrv(withGap), "hrv").chart;
    if (!chart) throw new Error("no chart");
    expect(chart.nights).toHaveLength(13);
    expect(linePath(chart.nights).match(/M/g)).toHaveLength(2);
    expect(chart.nights.at(-1)?.x).toBe(full?.nights.at(-1)?.x);
    expect(chart.headline).toBe("4 trên 13 đêm nằm ngoài mức quen");
  });

  test.each(TREND_METRICS)("no %s at all gives a sentence and no chart", (metric) => {
    const daily = { hrv: [], restingHeartRate: [], breathingRate: [], sleepTemperature: [] };
    const view = readTrend(health({ daily, sleep: [] }), metric);
    expect(view.chart).toBeNull();
    expect(plainText(view.sentence)).toContain("Chưa có số");
  });
});

const sameNights = (count: number) => withHrv(lastNights(Array<number>(count).fill(47)));

describe("too little history", () => {
  test("draws the nights without a band and says how many there are", () => {
    const view = readTrend(withHrv(lastNights([47, 45, 40, 49, 46, 48])), "hrv");
    expect(view.chart?.band).toBeNull();
    expect(view.chart?.nights.some(({ outside }) => outside)).toBe(false);
    expect(view.chart?.headline).toBe("Đã có 6 trên 14 đêm để biết mức quen");
    expect(view.chart?.waiting).toHaveLength(8);
    expect(plainText(view.sentence)).toBe(
      "HRV thường 46 ms, chưa đủ đêm để so hai tuần. Đêm qua 48 ms.",
    );
  });

  test("one night is not called usual and still has finite coordinates", () => {
    const view = readTrend(withHrv(lastNights([47])), "hrv");
    expect(plainText(view.sentence)).toBe("Mới có 1 đêm có số HRV. Đêm qua 47 ms.");
    expect(view.chart?.nights[0]?.y).toBe(75);
    expect(view.learning).toMatchObject({ value: "47 ms", have: 1, need: 14 });
  });

  test("the fourteenth night completes the count, and the next one has a usual range", () => {
    const full = readTrend(sameNights(14), "hrv");
    expect(full.learning).toMatchObject({ have: 14, need: 14 });
    expect(full.chart?.headline).toBe("Đã đủ đêm, từ đêm sau có mức quen");
    const known = readTrend(sameNights(15), "hrv");
    expect(known.learning).toBeNull();
    expect(known.chart?.waiting).toEqual([]);
  });

  test("a night that drops out before the next one is not counted", () => {
    const nights = lastNights([47, ...Array<null>(17).fill(null), ...Array<number>(13).fill(47)]);
    const view = readTrend(withHrv(nights), "hrv");
    expect(view.learning).toMatchObject({ have: 13, need: 14 });
    expect(view.chart?.headline).toBe("Đã có 13 trên 14 đêm để biết mức quen");
  });

  test("without any night there is no chart, only the count", () => {
    const view = readTrend(withHrv([]), "hrv");
    expect(view.chart).toBeNull();
    expect(view.learning).toMatchObject({ value: null, have: 0, progress: "Đã có 0 trên 14 đêm" });
  });
});

const weeks = (before: number, after: number) =>
  withHrv(lastNights([...Array<number>(7).fill(before), ...Array<number>(7).fill(after)]));

describe("the two weeks", () => {
  test("a change under the limit is steady, at the limit it is reported", () => {
    expect(sentence(weeks(45, 47.9), "hrv")).toContain("hai tuần giữ đều");
    expect(sentence(weeks(45, 48), "hrv")).toContain("tuần này thêm 3 ms");
    expect(sentence(weeks(48, 45), "hrv")).toContain("tuần này bớt 3 ms");
  });

  test("needs four nights in each week", () => {
    const four = [45, 45, 45, 45, null, null, null, 50, 50, 50, 50, null, null, 50];
    expect(sentence(withHrv(lastNights(four)), "hrv")).toContain("thêm 5 ms");
    expect(sentence(withHrv(lastNights([null, ...four.slice(1)])), "hrv")).toContain("chưa đủ đêm");
  });
});

test("a night Google is still working on is shown as provisional and not judged", () => {
  const sleep = wholeNights(sample.sleep).map((night) =>
    night.id === `mau-${TODAY}` ? { ...night, processed: false } : night,
  );
  const view = readTrend(health({ sleep }), "duration");
  expect(plainText(view.sentence)).toContain("Đêm qua 6\u00a0giờ 15\u00a0phút, tạm tính.");
  expect(view.chart?.nights.at(-1)).toMatchObject({ outside: false });
  expect(view.chart?.headline).toBe("3 trên 13 đêm nằm ngoài mức quen");
});

describe("late workouts", () => {
  const evening = sample.workouts?.find(({ id }) => id.endsWith("2026-12-24"));
  const lateOn = (dates: readonly string[]) =>
    dates.flatMap((date) => {
      if (!evening) return [];
      const shift = Date.parse(date) - Date.parse("2026-12-24");
      const move = (stamp: typeof evening.start) => ({ ...stamp, at: stamp.at + shift });
      return [{ ...evening, id: date, start: move(evening.start), end: move(evening.end) }];
    });

  test("the card stays hidden with four late nights, no workouts or an unknown source", () => {
    expect(readLateNights(health())).toBeNull();
    expect(readLateNights(health({ workouts: [] }))).toBeNull();
    expect(readLateNights(health({ workouts: null }))).toBeNull();
  });

  test("compares sleep from the first workout on", () => {
    const days = ["2026-12-11", "2026-12-13", "2026-12-17", "2026-12-20", "2026-12-24"];
    expect(readLateNights(health({ workouts: lateOn(days) }))).toEqual({
      title: "Đêm tập muộn thường ngủ ít hơn",
      note: "5 đêm tập xong sau 19:00, so với 9 đêm khác. Có thể còn do nhiều điều khác.",
      late: "6\u00a0giờ 21\u00a0phút",
      rest: "6\u00a0giờ 54\u00a0phút",
      isShorter: true,
    });
  });

  test("the title follows the numbers when late nights are longer", () => {
    const days = ["2026-12-11", "2026-12-15", "2026-12-18", "2026-12-19", "2026-12-21"];
    expect(readLateNights(health({ workouts: lateOn(days) }))).toMatchObject({
      title: "Đêm tập muộn thường ngủ nhiều hơn",
      isShorter: false,
    });
  });
});

test("the cycle card needs two finished cycles and at least one beat", () => {
  expect(readCycleNote(health())).toBe("Trước kỳ, tim nghỉ của bạn thường cao hơn 1 nhịp.");
  expect(readCycleNote(health({ periodStarts: sample.periodStarts.slice(-2) }))).toBeNull();
  const flat = sample.daily.restingHeartRate.map(({ date }) => ({ date, value: 58 }));
  expect(readCycleNote(health({ daily: { ...sample.daily, restingHeartRate: flat } }))).toBeNull();
});

test("the query names the metric and falls back to HRV", () => {
  for (const metric of TREND_METRICS) {
    expect(toTrendMetric(new URLSearchParams(trendSearch(metric)))).toBe(metric);
  }
  expect(toTrendMetric(new URLSearchParams("?chi-so=tim-nghi"))).toBe("resting");
  expect(toTrendMetric(new URLSearchParams("?chi-so=la"))).toBe("hrv");
  expect(toTrendMetric(new URLSearchParams())).toBe("hrv");
});
