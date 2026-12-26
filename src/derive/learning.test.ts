import { expect, test } from "vitest";
import { type Health, readHealth } from "#app/derive/health.ts";
import { readLatestNight } from "#app/derive/latest-night.ts";
import { learningNote, readLearning, sleepLearningNote } from "#app/derive/learning.ts";
import { plainText } from "#app/derive/sentence.ts";
import { adviceSentence, nightSentence } from "#app/derive/today.ts";
import { readWorkday } from "#app/derive/work.ts";
import { createSample } from "#shared/sample.ts";
import { wholeNights } from "#app/test/whole-nights.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const nights = wholeNights(sample.sleep);
const healthWith = (count: number): Health =>
  readHealth({ ...sample, sleep: count === 0 ? [] : nights.slice(-count) }, 0);

function notesOf(health: Health) {
  const learning = readLearning(health);
  return learning && [learning.progress, sleepLearningNote(health, learning)];
}

test("counts the nights so far, last night included", () => {
  expect(notesOf(healthWith(3))).toEqual([
    "Đã có 3 trên 14 ngày",
    "Đủ 14 ngày, app mới so từng đêm với mọi khi. Cán cân ngủ cần 5 đêm, còn 2 đêm nữa.",
  ]);
  expect(notesOf(healthWith(5))?.[1]).toBe("Đủ 14 ngày, app mới so từng đêm với mọi khi.");
});

test("comparing starts the day after the fourteenth night", () => {
  const learning = readLearning(healthWith(14));
  expect(learning?.progress).toBe("Đã có 14 trên 14 ngày");
  expect(learning && learningNote(learning)).toContain("Từ đêm sau");
  expect(readLearning(healthWith(15))).toBeNull();
  expect(readLearning(healthWith(0))?.progress).toBe("Đã có 0 trên 14 ngày");
});

test("a night too old for the next comparison is not counted once last night is in", () => {
  const recent = nights.slice(-13);
  const [first] = recent;
  if (!first) throw new Error("the sample has no nights");
  const shift = Date.parse("2026-11-25") - Date.parse(first.id.slice(4));
  const move = (stamp: typeof first.start) => ({ ...stamp, at: stamp.at + shift });
  const oldest = {
    ...first,
    id: "mau-2026-11-25",
    start: move(first.start),
    end: move(first.end),
  };
  const progress = (sleep: typeof nights) =>
    readLearning(readHealth({ ...sample, sleep }, 0))?.progress;
  expect(progress([oldest, ...recent])).toBe("Đã có 13 trên 14 ngày");
  expect(progress([oldest, ...recent.slice(0, -1)])).toBe("Đã có 13 trên 14 ngày");
});

test("names the latest night by its morning and compares its stages", () => {
  const past = nights.filter(({ id }) => !id.startsWith(`mau-${TODAY}`));
  expect(readLatestNight(readHealth({ ...sample, sleep: past }, 0))).toEqual({
    morning: "Sáng thứ Năm 24/12",
    time: "6\u00a0giờ 45\u00a0phút",
    span: expect.stringMatching(/^\d+:\d\d đến \d+:\d\d$/),
    stages: [
      { name: "Ngủ sâu", time: expect.any(String), usual: expect.stringMatching(/^thường /) },
      { name: "Ngủ mơ (REM)", time: expect.any(String), usual: expect.stringMatching(/^thường /) },
    ],
  });
  const unfinished = past.map((night, index) =>
    index === past.length - 1 ? { ...night, processed: false } : night,
  );
  expect(readLatestNight(readHealth({ ...sample, sleep: unfinished }, 0))?.morning).toBe(
    "Sáng thứ Tư 23/12",
  );
  expect(readLatestNight(healthWith(1))).toBeNull();
});

test("does not judge how hard to go until there is a usual", () => {
  const early = healthWith(3);
  expect(plainText(nightSentence(early, 19))).not.toContain("chu kỳ");
  expect(plainText(adviceSentence(early))).toMatch(/^Thêm 3\.788 bước là đủ\. Tối /);
  expect(readWorkday(early).sleepNote).toBeNull();
  expect(plainText(adviceSentence(healthWith(15)))).toMatch(/^Hôm nay đi nhẹ thôi/);
  expect(readWorkday(healthWith(15)).sleepNote).not.toBeNull();
});
