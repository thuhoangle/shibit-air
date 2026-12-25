import type { SleepSession } from "tinh-toan";
import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { sleptLittle } from "#app/derive/learning.ts";
import { plainText } from "#app/derive/sentence.ts";
import { readSleepNight } from "#app/derive/sleep-night.ts";
import { nightSentence } from "#app/derive/today.ts";
import { createSample } from "#shared/sample.ts";

const sample = createSample();
const at = (clock: string) => ({
  at: Date.parse(`2026-12-25T${clock}:00+07:00`),
  offsetMinutes: 420,
});
const nap = (change: Partial<SleepSession>): SleepSession => ({
  id: "nap",
  start: at("12:30"),
  end: at("13:40"),
  minutesAsleep: 60,
  processed: true,
  ...change,
});
const sleepWith = (extra: SleepSession[], processed = true) => [
  ...sample.sleep.map((night) => (night === sample.sleep.at(-1) ? { ...night, processed } : night)),
  ...extra,
];
const healthOf = (sleep: SleepSession[]) => readHealth({ ...sample, sleep }, 0);

function bothScreens(sleep: SleepSession[]): [string, string] {
  const health = healthOf(sleep);
  const night = readSleepNight(health);
  if (!("joined" in night)) throw new Error(`expected a night, got ${night.status}`);
  return [plainText(nightSentence(health, null)), plainText(night.joined.sentence)];
}

test.each<[string, SleepSession[], string]>([
  ["no nap", sleepWith([]), "ngủ 6\u00a0giờ 15\u00a0phút, thiếu 1\u00a0giờ."],
  ["a nap", sleepWith([nap({})]), "ngủ 6\u00a0giờ 15\u00a0phút, thêm giấc ngày thì đủ giấc."],
  [
    "a nap of unknown length",
    sleepWith([nap({ minutesAsleep: null })]),
    "ngủ 6\u00a0giờ 15\u00a0phút. Chưa rõ giấc ngày bạn ngủ bao lâu.",
  ],
  [
    "a nap still being processed",
    sleepWith([nap({ processed: false })]),
    "ngủ 6\u00a0giờ 15\u00a0phút. Chưa rõ giấc ngày bạn ngủ bao lâu.",
  ],
  [
    "a nap after an unfinished night",
    sleepWith([nap({})], false),
    "ngủ chừng 6\u00a0giờ 15\u00a0phút, Google còn đang tính.",
  ],
  [
    "an unknown nap after an unfinished night",
    sleepWith([nap({ minutesAsleep: null })], false),
    "ngủ chừng 6\u00a0giờ 15\u00a0phút, Google còn đang tính.",
  ],
])("says the same length on both screens with %s", (_, sleep, words) => {
  const [today, sleepScreen] = bothScreens(sleep);
  expect(today).toContain(`Đêm qua bạn ${words}`);
  expect(sleepScreen).toContain(`Bạn ${words}`);
});

test("counts a nap when judging whether the day was short", () => {
  expect(sleptLittle(healthOf(sleepWith([])))).toBe(true);
  expect(sleptLittle(healthOf(sleepWith([nap({})])))).toBe(false);
  expect(sleptLittle(healthOf(sleepWith([nap({ minutesAsleep: null })])))).toBe(false);
});
