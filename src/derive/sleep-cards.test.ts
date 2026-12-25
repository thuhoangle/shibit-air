import type { DailyValue } from "tinh-toan";
import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { type CyclePhase, readBreathCard, readTonightCard } from "#app/derive/sleep-cards.ts";
import { readHeartCard } from "#app/derive/sleep-heart.ts";
import { readRhythm } from "#app/derive/sleep-rhythm.ts";
import { createSample } from "#shared/sample.ts";
import type { NightDetail, Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const withChange = (change: Partial<Snapshot>) => readHealth({ ...sample, ...change }, 0);
const time = (text: string) => Date.parse(`${text}+07:00`);
const pastNights = sample.sleep.filter(({ id }) => !id.startsWith(`mau-${TODAY}`));
const beforePeriod: CyclePhase = { phase: "Trước kỳ", lateDays: 0, isFirstGuess: false };

const today = (values: readonly DailyValue[], value: number) =>
  values.map((entry) => (entry.date === TODAY ? { ...entry, value } : entry));
const lastDetail = (change: Partial<NightDetail>) =>
  sample.nightDetails.map((detail) => (detail.date === TODAY ? { ...detail, ...change } : detail));

test("tells tonight's bedtime and how it sits with the usual one", () => {
  expect(readTonightCard(withChange({}))).toEqual({
    title: "Tối nay ngủ trước 0:15",
    note: "Mai 8:00 có lịch. Ngủ đúng giờ quen 23:28 thì còn dư 47\u00a0phút.",
  });
  const early = [
    {
      sourceId: "mau-ca-nhan",
      start: time("2026-12-26T06:45"),
      end: time("2026-12-26T07:15"),
      title: null,
    },
  ];
  expect(readTonightCard(withChange({ busyTimes: early })).note).toBe(
    "Mai 6:45 có lịch. Ngủ đúng giờ quen 23:28 thì thiếu 28\u00a0phút.",
  );
});

test("does not mention an event or a usual bedtime it does not know", () => {
  const card = readTonightCard(withChange({ busyTimes: [], sleep: sample.sleep.slice(-5) }));
  expect(card).toEqual({
    title: "Tối nay ngủ trước 1:45",
    note: "Để dậy 9:00. Ngủ giờ đó thì đủ 7\u00a0giờ 15\u00a0phút.",
  });
});

test("drops the usual bedtime once it has gone by", () => {
  expect(readTonightCard(withChange({ sampleNow: time("2026-12-25T23:50") }))).toEqual({
    title: "Tối nay ngủ trước 0:15",
    note: "Mai 8:00 có lịch.",
  });
});

test("offers the time left once bedtime has passed", () => {
  expect(readTonightCard(withChange({ sampleNow: time("2026-12-26T01:30") }))).toEqual({
    title: "Ngủ ngay thì còn được 6\u00a0giờ",
    note: "Hôm nay 8:00 có lịch.",
  });
});

test("compares breathing, oxygen and skin with the user's own nights", () => {
  expect(readBreathCard(withChange({}), null)).toEqual({
    title: "Hơi thở đều, da hơi ấm",
    note: null,
    values: [
      { name: "Oxy máu", value: "97%", usual: "94–98" },
      { name: "Nhịp thở", value: "14,4", usual: "13,7–14,7" },
      { name: "Da", value: "+0,3°", usual: "so với nền" },
    ],
    cycle: null,
  });
  const unusual = withChange({
    oxygen: today(sample.oxygen ?? [], 90),
    daily: {
      ...sample.daily,
      breathingRate: today(sample.daily.breathingRate, 18),
      sleepTemperature: today(sample.daily.sleepTemperature, 33.5),
    },
  });
  expect(readBreathCard(unusual, null)?.title).toBe(
    "Oxy máu thấp hơn mọi khi, thở nhanh hơn mọi khi, da hơi mát",
  );
});

const cycleOf = (change: Partial<CyclePhase>, snapshot: Partial<Snapshot> = {}) =>
  readBreathCard(withChange(snapshot), { ...beforePeriod, ...change })?.cycle;

test("mentions the period only when the cycle is known and the skin is warm", () => {
  expect(cycleOf({})).toBe("Đang trước kỳ");
  expect(cycleOf({ phase: "Sau kỳ" })).toBeNull();
  expect(cycleOf({ lateDays: 2 })).toBeNull();
  expect(cycleOf({ isFirstGuess: true })).toBeNull();
  const cool = today(sample.daily.sleepTemperature, 33.9);
  expect(cycleOf({}, { daily: { ...sample.daily, sleepTemperature: cool } })).toBeNull();
});

test("leaves out readings that are missing and never guesses a usual", () => {
  const daily = { ...sample.daily, breathingRate: sample.daily.breathingRate.slice(-5) };
  const card = readBreathCard(withChange({ oxygen: null, daily }), null);
  expect(card?.values.map(({ name, usual }) => [name, usual])).toEqual([
    ["Nhịp thở", null],
    ["Da", "so với nền"],
  ]);
  const none = { ...sample.daily, breathingRate: [], sleepTemperature: [] };
  expect(readBreathCard(withChange({ oxygen: null, daily: none }), null)).toBeNull();
});

const usualBreathing = (processed: boolean) => {
  const sleep = sample.sleep.map((night) =>
    night.id === "mau-2026-12-20" ? { ...night, processed } : night,
  );
  const daily = { ...sample.daily, breathingRate: sample.daily.breathingRate.slice(-15) };
  const card = readBreathCard(withChange({ sleep, daily, oxygen: null }), null);
  return card?.values.find(({ name }) => name === "Nhịp thở")?.usual;
};

test("does not compare with a night Google is still working on", () => {
  expect(usualBreathing(true)).toMatch(/–/);
  expect(usualBreathing(false)).toBeNull();
});

test("tells when the heart slowed down against other nights", () => {
  const card = readHeartCard(withChange({}));
  expect(card).toMatchObject({
    title: "Tim chậm lại trễ hơn 50\u00a0phút",
    note: "Thấp nhất 54 lúc 4:20, thường là 52 lúc 3:30.",
  });
  expect(card?.chart).toMatchObject({ start: "23:48", end: "6:31" });
  expect(card?.chart?.bands).toHaveLength(1);
});

const lastHeartRate = sample.nightDetails.at(-1)?.heartRate;
if (!lastHeartRate) throw new Error("the sample has a heart rate");

test("breaks the heart line where the band recorded nothing", () => {
  const heartRate = lastHeartRate;
  const bpm = heartRate.bpm.map((value, step) => (step === 10 ? null : value));
  const card = readHeartCard(
    withChange({ nightDetails: lastDetail({ heartRate: { ...heartRate, bpm } }) }),
  );
  expect(card?.chart?.curves.map((curve) => curve.length)).toEqual([10, 29]);
  const empty = { ...heartRate, bpm: heartRate.bpm.map(() => null) };
  const without = readHeartCard(withChange({ nightDetails: lastDetail({ heartRate: empty }) }));
  expect(without).toMatchObject({ chart: null, note: "Thấp nhất lúc 4:20, thường là lúc 3:30." });
});

test("keeps the lowest dot on last night's line when its own step is missing", () => {
  const withoutLowest = lastHeartRate.bpm.map((value, step) => (step === 27 ? null : value));
  const moved = readHeartCard(
    withChange({
      nightDetails: lastDetail({ heartRate: { ...lastHeartRate, bpm: withoutLowest } }),
    }),
  );
  const curveBottom = Math.max(...(moved?.chart?.curves.flat().map(([, y]) => y) ?? []));
  expect(moved?.chart?.lowest[1]).toBe(curveBottom);
});

test("draws no usual heart range before there are 14 nights", () => {
  const card = readHeartCard(withChange({ nightDetails: sample.nightDetails.slice(-8) }));
  expect(card).toMatchObject({
    title: "Tim chậm nhất lúc 4:20",
    note: "Thấp nhất 54 nhịp.",
  });
  expect(card?.chart?.bands).toEqual([]);
  expect(readHeartCard(withChange({ sleep: pastNights }))).toBeNull();
  const unknown = lastDetail({ lowestHeartRateAt: null });
  expect(readHeartCard(withChange({ nightDetails: unknown }))).toBeNull();
});

test("shows 14 nights against the usual times", () => {
  const rhythm = readRhythm(withChange({}));
  expect(rhythm?.nights).toHaveLength(14);
  expect(rhythm?.lines.map((line) => line.time)).toEqual(["23:28", "6:29"]);
  expect(rhythm?.nights.at(-1)).toMatchObject({
    title: "Đêm qua ngủ muộn 20\u00a0phút",
    text: "23:48 đến 6:31, ngủ 6\u00a0giờ 15\u00a0phút.",
    stages: [{ time: "1\u00a0giờ 22\u00a0phút" }, { time: "58\u00a0phút" }],
  });
});

test("adds up the stages of a night that came without totals", () => {
  const rhythm = readRhythm(withChange({ nightDetails: lastDetail({ stageMinutes: null }) }));
  expect(rhythm?.nights.at(-1)?.stages.map((stage) => stage.time)).toEqual([
    "1\u00a0giờ 22\u00a0phút",
    "58\u00a0phút",
  ]);
});

test("leaves a gap for a missing night and starts on the newest one", () => {
  const rhythm = readRhythm(withChange({ sleep: pastNights }));
  expect(rhythm?.nights.at(-1)).toBeNull();
  expect(rhythm?.newest).toBe("2026-12-24");
  expect(rhythm?.nights.at(-2)?.title).toBe("Sáng 24/12, ngủ sớm 6\u00a0phút");
  expect(readRhythm(withChange({ sleep: [] }))).toBeNull();
});

const minutes = (text: string) => ({ at: time(text), offsetMinutes: 420 });

test("keeps every night inside the drawing, however late or long", () => {
  const late = {
    id: "late",
    start: minutes("2026-12-25T03:00"),
    end: minutes("2026-12-25T13:30"),
    minutesAsleep: 600,
    processed: true,
  };
  const nights = readRhythm(withChange({ sleep: [...pastNights, late] }))?.nights ?? [];
  expect(nights.every((night) => night && night.top >= 0 && night.top + night.height <= 120)).toBe(
    true,
  );
});

test("compares no times while there are too few nights", () => {
  const rhythm = readRhythm(withChange({ sleep: sample.sleep.slice(-5) }));
  expect(rhythm?.lines).toEqual([]);
  expect(rhythm?.nights.at(-1)?.title).toBe("Đêm qua ngủ từ 23:48");
});
