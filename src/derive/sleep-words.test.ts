import type { SleepSession } from "tinh-toan";
import { expect, test } from "vitest";
import { readHealth, sleptLittle } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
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

test.each<[string, SleepSession[], string]>([
  ["no nap", sleepWith([]), "ngủ 6g 15p, thiếu 1 giờ."],
  ["a nap", sleepWith([nap({})]), "ngủ 6g 15p, thêm giấc ngày thì đủ giấc."],
  [
    "a nap of unknown length",
    sleepWith([nap({ minutesAsleep: null })]),
    "ngủ 6g 15p. Chưa rõ giấc ngày bạn ngủ bao lâu.",
  ],
  [
    "a nap still being processed",
    sleepWith([nap({ processed: false })]),
    "ngủ 6g 15p. Chưa rõ giấc ngày bạn ngủ bao lâu.",
  ],
  [
    "a nap after an unfinished night",
    sleepWith([nap({})], false),
    "ngủ chừng 6g 15p, Google còn đang tính.",
  ],
  [
    "an unknown nap after an unfinished night",
    sleepWith([nap({ minutesAsleep: null })], false),
    "ngủ chừng 6g 15p, Google còn đang tính.",
  ],
])("says the length of the night alone with %s", (_, sleep, words) => {
  expect(plainText(nightSentence(healthOf(sleep), null))).toContain(`Đêm qua bạn ${words}`);
});

test("counts a nap when judging whether the day was short", () => {
  expect(sleptLittle(healthOf(sleepWith([])))).toBe(true);
  expect(sleptLittle(healthOf(sleepWith([nap({})])))).toBe(false);
  expect(sleptLittle(healthOf(sleepWith([nap({ minutesAsleep: null })])))).toBe(false);
});
