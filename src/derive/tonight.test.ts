import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { readTonightCard } from "#app/derive/sleep-cards.ts";
import { adviceSentence } from "#app/derive/today.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const at = (time: string) => Date.parse(`2026-12-${time}:00+07:00`);

function bothScreens(now: string, change: Partial<Snapshot> = {}) {
  const health = readHealth({ ...sample, sampleNow: at(now), ...change }, 0);
  return { advice: plainText(adviceSentence(health)), card: readTonightCard(health) };
}

test.each([true, false])("plans the next night after waking up, processed: %s", (processed) => {
  const sleep = sample.sleep.map((night) => ({ ...night, processed }));
  const { advice, card } = bothScreens("25T06:45", { sleep });
  expect(advice).toContain("Tối ngủ trước 0:15 vì mai 8:00 có lịch.");
  expect(card.title).toBe("Tối nay ngủ trước 0:15");
  expect(card.note).toMatch(/^Mai 8:00 có lịch\./);
});

test("keeps to the night in progress until there is a sleep for it", () => {
  const sleep = sample.sleep.slice(0, -2);
  const { advice, card } = bothScreens("25T05:00", { sleep });
  expect(advice).toContain("Ngủ ngay thì còn được 4\u00a0giờ.");
  expect(card.title).toBe("Ngủ ngay thì còn được 4\u00a0giờ");
});

test("keeps to the night in progress after waking up in the middle of it", () => {
  const sleep = sample.sleep.slice(0, -1);
  const { advice, card } = bothScreens("25T02:55", { sleep });
  expect(advice).toContain("Ngủ ngay thì còn được 6\u00a0giờ 5\u00a0phút.");
  expect(card).toEqual({
    title: "Ngủ ngay thì còn được 6\u00a0giờ 5\u00a0phút",
    note: "Để dậy 9:00.",
  });
});

test("calls an event later the same day today", () => {
  const { advice, card } = bothScreens("26T00:05");
  expect(advice).toContain("Tối nay ngủ trước 0:15 vì hôm nay 8:00 có lịch.");
  expect(card.note).toBe("Hôm nay 8:00 có lịch.");
});

test("says it is time to wake up when no time is left to sleep", () => {
  const event = {
    sourceId: "mau-ca-nhan",
    start: at("26T06:00"),
    end: at("26T07:00"),
    title: null,
  };
  const { advice, card } = bothScreens("26T05:40", { busyTimes: [event] });
  expect(advice).toContain("Đã tới giờ dậy 5:30.");
  expect(advice).not.toContain("0\u00a0phút");
  expect(card.title).toBe("Đã tới giờ dậy 5:30");
});
