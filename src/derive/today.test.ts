import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { readLastNight } from "#app/derive/last-night.ts";
import { plainText } from "#app/derive/sentence.ts";
import { adviceSentence, greeting, nightSentence } from "#app/derive/today.ts";
import { readVitalCard } from "#app/derive/vital-card.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const withChange = (change: Partial<Snapshot>) => readHealth({ ...sample, ...change }, 0);
const at = (time: string) => Date.parse(`${time}+07:00`);
const night = (change: Partial<Snapshot>, cycleDay: number | null = null) =>
  plainText(nightSentence(withChange(change), cycleDay));
const advice = (change: Partial<Snapshot>) => plainText(adviceSentence(withChange(change)));

const pastNights = sample.sleep.filter(({ id }) => !id.startsWith(`mau-${TODAY}`));
const lastPart = sample.sleep.at(-1);
if (!lastPart) throw new Error("the sample has no nights");
const replaceLastNight = (change: Partial<typeof lastPart>) => [
  ...sample.sleep.slice(0, -1),
  { ...lastPart, ...change },
];
const withoutToday = {
  hrv: sample.daily.hrv.filter(({ date }) => date !== TODAY),
  restingHeartRate: sample.daily.restingHeartRate.filter(({ date }) => date !== TODAY),
};

test("tells the sample night and day as the mockup does", () => {
  expect(night({}, 19)).toBe(
    "Đêm qua bạn ngủ 6\u00a0giờ 15\u00a0phút, thiếu 1\u00a0giờ. Tim 61 hơi cao, HRV 38 hơi thấp, lại đang ngày 19 của chu kỳ.",
  );
  expect(advice({})).toBe(
    "Hôm nay đi nhẹ thôi, thêm 3.788 bước là đủ. Tối ngủ trước 0:15 vì mai 8:00 có lịch.",
  );
});

test("says nothing about a heart that has no reading, and never writes zero", () => {
  const daily = { ...sample.daily, ...withoutToday };
  expect(night({ sleep: pastNights, daily, bandWear: null })).toBe("Chưa có số của đêm qua.");
  expect(night({ daily }, 19)).toBe(
    "Đêm qua bạn ngủ 6\u00a0giờ 15\u00a0phút, thiếu 1\u00a0giờ. Đang ngày 19 của chu kỳ.",
  );
});

test("marks a night Google is still working on", () => {
  expect(night({ sleep: replaceLastNight({ processed: false }) })).toContain(
    "ngủ chừng 6\u00a0giờ 15\u00a0phút, Google còn đang tính.",
  );
  expect(night({ sleep: replaceLastNight({ minutesAsleep: null }) })).toContain("chưa rõ");
});

test("treats up to ten minutes short as enough", () => {
  expect(night({ sleep: replaceLastNight({ minutesAsleep: 425 - 172 }) })).toContain("đủ giấc");
});

test("leaves out the comparison while there are too few nights", () => {
  const daily = {
    ...sample.daily,
    hrv: sample.daily.hrv.slice(-5),
    restingHeartRate: sample.daily.restingHeartRate.slice(-5),
  };
  expect(night({ daily })).toContain("Tim 61 và HRV 38.");
});

test("falls back to the usual wake time without an early event or a calendar", () => {
  expect(advice({ busyTimes: [] })).toContain("Tối ngủ trước 1:45 để dậy 9:00.");
  expect(advice({ calendars: [], busyTimes: [] })).toContain(
    "Tối ngủ trước 1:45 theo giờ dậy quen, vì app chưa đọc lịch nào.",
  );
});

test("offers the time that is left once bedtime has passed", () => {
  expect(advice({ sampleNow: at("2026-12-26T01:30:00") })).toContain(
    "Ngủ ngay thì còn được 6\u00a0giờ.",
  );
});

test("does not ask for more steps when the goal is met or steps are unknown", () => {
  expect(advice({ steps: [{ date: TODAY, value: 9000 }] })).toContain("bước chân đã đủ.");
  expect(advice({ steps: [] })).toContain("Hôm nay đi nhẹ thôi. Tối");
});

test("lists what was unlike other nights", () => {
  expect(readLastNight(withChange({}))).toEqual({
    status: "ok",
    differences: [
      { time: "23:48", title: "Đi ngủ muộn 20\u00a0phút", usual: "Thường 23:28" },
      { time: "2:46", title: "Tỉnh 8\u00a0phút", usual: "Thường ngủ liền một mạch" },
      { time: "4:20", title: "Tim chậm nhất, trễ 50\u00a0phút", usual: "Thường 3:30" },
    ],
  });
});

test("does not call a night unusual before there is a usual", () => {
  expect(readLastNight(withChange({ sleep: sample.sleep.slice(-5) }))).toEqual({
    status: "not-enough-data",
    have: 3,
    need: 14,
  });
  expect(readLastNight(withChange({ sleep: pastNights })).status).toBe("no-night");
});

test("keeps a gap in the vital chart for a night without a reading", () => {
  const area = { nights: 7, left: 8, right: 143, bandTop: 100, bandHeight: 36, lowest: 142 };
  const daily = {
    ...sample.daily,
    restingHeartRate: sample.daily.restingHeartRate.filter(({ date }) => date !== "2026-12-22"),
  };
  expect(readVitalCard(withChange({}), "restingHeartRate", area)).toMatchObject({
    value: "61",
    verdict: "Hơi cao",
    usual: "Thường 55–60",
  });
  const card = readVitalCard(withChange({ daily }), "restingHeartRate", area);
  expect(card.points.filter((point) => point === null)).toHaveLength(1);
  const empty = { ...sample.daily, restingHeartRate: [] };
  const missing = readVitalCard(withChange({ daily: empty }), "restingHeartRate", area);
  expect(missing).toMatchObject({ value: null, usual: "Đêm qua chưa có số" });
});

test.each([
  [3 * 60, "Chào buổi tối"],
  [4 * 60, "Chào buổi sáng"],
  [11 * 60, "Chào buổi trưa"],
  [14 * 60 + 12, "Chào buổi chiều"],
  [18 * 60, "Chào buổi tối"],
])("greets at minute %i", (minute, words) => {
  expect(greeting(minute)).toBe(words);
});
