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
  expect(card.day?.bars.map(({ phase }) => phase)).toEqual([
    "free",
    "past",
    "past",
    "ahead",
    "ahead",
  ]);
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

const asideWith = (calendars: Snapshot["calendars"]) =>
  readWorkCard(health({ calendars, busyTimes: [] })).day?.aside;

test("does not say there are no meetings while a work calendar was never read", () => {
  const blocked = sample.calendars
    .filter(({ label }) => label === "work")
    .map((source) => ({ ...source, id: "second", connection: { status: "blocked" as const } }));
  expect(asideWith(sample.calendars)).toBe("Không có họp");
  expect(asideWith([...sample.calendars, ...blocked])).toBeNull();
  const { day } = readWorkCard(health({ calendars: [...sample.calendars, ...blocked] }));
  expect(day?.aside).toBe("Họp ít nhất 2\u00a0giờ 45\u00a0phút");
  expect(day?.bars.map(({ phase }) => phase)).not.toContain("free");
});

test("leaves out the current time outside working hours", () => {
  expect(readWorkCard(health({ sampleNow: at("2026-12-25T21:00:00") })).day?.now).toBeNull();
});

test("shows and says which time is personal", () => {
  const { day } = readWorkCard(health());
  expect(day?.bars.map(({ isPersonal }) => isPersonal)).toEqual([false, false, false, false, true]);
  expect(day?.summary).toMatch(/Họp 15:30–17:00, Việc cá nhân 17:30–18:15$/);
});

test("names the soonest event still to come today, whatever its kind", () => {
  const nextAt = (time: string) =>
    readWorkCard(health({ sampleNow: at(`2026-12-25T${time}:00`) })).next;
  expect(nextAt("11:10")).toMatchObject({ lead: "Buổi họp kế", time: "15:30", kind: "work" });
  expect(nextAt("16:00")).toEqual({
    lead: "Việc cá nhân",
    time: "17:30",
    name: "Khám răng",
    kind: "personal",
  });
  expect(nextAt("17:30")).toBeNull();
  const busyTimes = sample.busyTimes.map((time) => ({ ...time, title: null }));
  expect(readWorkCard(health({ busyTimes })).next?.name).toBe("Công việc");
});

test("gives no total while only the personal calendar is read", () => {
  const calendars = sample.calendars.filter(({ label }) => label === "personal");
  expect(readWorkCard(health({ calendars })).day).toMatchObject({ aside: null });
});
