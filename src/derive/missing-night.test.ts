import type { WornStretch } from "tinh-toan";
import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import {
  lostNightCard,
  missingSentence,
  missingVitalsCard,
  readMissingNight,
  syncCard,
} from "#app/derive/missing-night.ts";
import { plainText } from "#app/derive/sentence.ts";
import { adviceSentence, nightSentence } from "#app/derive/today.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const at = (text: string) => Date.parse(`2026-12-${text}:00+07:00`);
const pastNights = sample.sleep.filter(({ id }) => !id.startsWith(`mau-${TODAY}`));
const EVENING: WornStretch = [at("24T08:00"), at("24T23:10")];
const MORNING: WornStretch = [at("25T06:35"), at("25T14:00")];

function withBand(
  worn: readonly WornStretch[],
  bandSyncAt: number | null = null,
  change: Partial<Snapshot> = {},
) {
  const daily = {
    ...sample.daily,
    hrv: sample.daily.hrv.filter(({ date }) => date !== TODAY),
    restingHeartRate: sample.daily.restingHeartRate.filter(({ date }) => date !== TODAY),
  };
  const bandWear = { checkedFrom: at("24T02:12"), worn };
  return readHealth({ ...sample, sleep: pastNights, daily, bandWear, bandSyncAt, ...change }, 0);
}

function wordsOf(health: ReturnType<typeof withBand>) {
  const night = readMissingNight(health);
  if (!night) throw new Error("last night is there");
  return {
    sentence: plainText(missingSentence(health, night, "screen")),
    sync: syncCard(night)?.title ?? null,
    lost: lostNightCard(night)?.title ?? null,
    vitals: missingVitalsCard(night).note,
  };
}

test("a night the band did not measure says between which times", () => {
  expect(wordsOf(withBand([EVENING, MORNING]))).toEqual({
    sentence: "Đêm qua không có số, vì vòng không đo từ 23:10 đến 6:35.",
    sync: null,
    lost: "Đêm này không lấy lại được",
    vitals: "Hai số này cần đo lúc ngủ. Đêm nay đeo vòng, sáng mai có lại.",
  });
  expect(wordsOf(withBand([EVENING], at("25T09:30"))).sentence).toBe(
    "Đêm qua không có số, vì vòng không đo từ 23:10.",
  );
  expect(wordsOf(withBand([MORNING])).sentence).toBe(
    "Đêm qua không có số, vì vòng không đo đến 6:35.",
  );
});

test("without anything since, it says it cannot tell and how to sync", () => {
  expect(wordsOf(withBand([EVENING]))).toEqual({
    sentence: "Chưa có số nào từ vòng, kể từ 23:10 hôm qua.",
    sync: "Đồng bộ vòng",
    lost: null,
    vitals: "Hai số này cần đo lúc ngủ. Có số đêm qua thì app hiện ngay.",
  });
  expect(wordsOf(withBand([], at("22T22:40"))).sentence).toBe(
    "Vòng chưa đồng bộ, lần cuối là 22:40 ngày 22/12.",
  );
  expect(wordsOf(withBand([])).sentence).toBe("Hơn một ngày nay chưa có số nào từ vòng.");
});

test("a worn night without a sleep is not called unworn", () => {
  expect(wordsOf(withBand([[at("24T08:00"), at("25T14:00")]]))).toMatchObject({
    sentence: "Vòng có đo đêm qua, nhưng Google chưa có giấc ngủ.",
    sync: "Chờ giấc ngủ từ Google",
    lost: null,
  });
});

test.each<[string, Partial<Snapshot>]>([
  ["the usual wake time has not come", { sampleNow: at("25T08:30") }],
  [
    "the app has not read since",
    { healthConnection: { status: "ok", lastSyncAt: at("25T08:00") } },
  ],
  [
    "the sign-in ended",
    { healthConnection: { status: "sign-in-expired", lastSyncAt: at("25T06:00") } },
  ],
  ["the last read failed", { healthConnection: { status: "failing", lastSyncAt: at("25T06:00") } }],
  ["the band was not asked about", { bandWear: null }],
])("gives no reason when %s", (_, change) => {
  expect(wordsOf(withBand([EVENING, MORNING], null, change))).toMatchObject({
    sentence: "Chưa có số của đêm qua.",
    sync: null,
    lost: null,
  });
});

test("one refused type does not hide the reason, as long as sleep was read", () => {
  const change: Partial<Snapshot> = {
    healthConnection: { status: "failing", lastSyncAt: at("25T14:00") },
  };
  expect(wordsOf(withBand([EVENING, MORNING], null, change)).lost).not.toBeNull();
});

test("gives no reason to someone who sleeps after the wake time in Settings", () => {
  const bySleeper = pastNights.map((record) => ({
    ...record,
    start: { ...record.start, at: record.start.at + 10 * 3_600_000 },
    end: { ...record.end, at: record.end.at + 10 * 3_600_000 },
  }));
  expect(wordsOf(withBand([EVENING], null, { sleep: bySleeper })).sentence).toBe(
    "Chưa có số của đêm qua.",
  );
});

test("the first day has no night to miss", () => {
  expect(wordsOf(withBand([MORNING], null, { sleep: [] }))).toMatchObject({
    sentence: "Chưa có đêm nào để xem.",
    vitals: "Hai số này cần đo lúc ngủ. Đêm nay đeo vòng, sáng mai có.",
  });
});

test("advice that needs last night disappears", () => {
  const lost = withBand([EVENING, MORNING]);
  expect(plainText(nightSentence(lost, 19))).not.toContain("chu kỳ");
  expect(plainText(adviceSentence(lost))).toBe(
    "Thêm 3.788 bước là đủ. Tối ngủ trước 0:15 vì mai 8:00 có lịch.",
  );
  expect(plainText(adviceSentence(withBand([EVENING])))).toBe(
    "Tối nay ngủ trước 0:15 vì mai 8:00 có lịch.",
  );
});
