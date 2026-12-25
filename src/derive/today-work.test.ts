import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { readWorkCard } from "#app/derive/today-work.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const health = (change: Partial<Snapshot> = {}) => readHealth({ ...sample, ...change }, 0);
const at = (time: string) => Date.parse(`${time}+07:00`);

test("draws today's meetings to scale and points at the next one", () => {
  const card = readWorkCard(health());
  expect(card.headline).toBe("Trống 1\u00a0giờ 18\u00a0phút tới buổi họp kế");
  expect(card.day?.aside).toBe("Họp 2\u00a0giờ 45\u00a0phút");
  expect(card.day?.bars.map(({ kind }) => kind)).toEqual(["free", "past", "past", "ahead"]);
  expect(card.day?.bars[3]).toMatchObject({ x: 234, width: 54 });
  expect(card.day?.next).toEqual({ x: 234, label: "15:30" });
  expect(card.day?.now?.x).toBeCloseTo(187.2);
});

test("draws no schedule when no calendar is connected", () => {
  const card = readWorkCard(health({ calendars: [], busyTimes: [] }));
  expect(card.day).toBeNull();
  expect(card.headline).toBe("App chưa đọc lịch nào");
});

test("says when a calendar is missing from the picture", () => {
  const calendars = sample.calendars.map((source) =>
    source.label === "work" ? { ...source, connection: { status: "blocked" as const } } : source,
  );
  expect(readWorkCard(health({ calendars })).problem).toContain("giờ họp có thể thiếu");
});

test("leaves out the current time outside working hours", () => {
  expect(readWorkCard(health({ sampleNow: at("2026-12-25T21:00:00") })).day?.now).toBeNull();
});
