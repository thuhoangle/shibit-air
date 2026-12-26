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

const span = (from: string, to: string) => ({
  sourceId: "mau-cong-viec",
  start: at(`2026-12-25T${from}:00`),
  end: at(`2026-12-25T${to}:00`),
});
const piece = (
  from: string,
  to: string,
  titles: readonly string[],
  starting: readonly string[] | null = titles,
) => ({ ...span(from, to), titles, starting });

test("points at the next event inside a busy stretch", () => {
  const card = readWorkCard(
    health({
      sampleNow: at("2026-12-25T10:00:00"),
      busyTimes: [{ ...span("09:30", "11:30"), title: null }],
      namedTimes: [piece("09:30", "10:30", ["A"]), piece("10:30", "11:30", ["B"])],
    }),
  );
  expect(card.next).toMatchObject({ time: "10:30", name: "B" });
  expect(card.day?.next?.label).toBe("10:30");
  expect(card.day?.bars).toHaveLength(1);
  expect(card.headline).toBe("Đang họp tới 11:30");
});

const nextAt = (clock: string, namedTimes: readonly ReturnType<typeof piece>[]) => {
  const later = { ...span("15:00", "16:00"), title: null };
  const busyTimes = [{ ...span("09:00", "12:00"), title: null }, later];
  const card = readWorkCard(
    health({ sampleNow: at(`2026-12-25T${clock}:00`), busyTimes, namedTimes }),
  );
  return [card.next?.time, card.next?.name, card.day?.next?.label];
};

test("the next event is one that starts, not one that goes on after another ends", () => {
  const nested = [
    piece("09:00", "10:30", ["Daily sync"]),
    piece("10:30", "11:00", ["Daily sync", "Daily"], ["Daily"]),
    piece("11:00", "12:00", ["Daily sync"], null),
  ];
  expect(nextAt("09:30", nested)).toEqual(["10:30", "Daily", "10:30"]);
  expect(nextAt("10:45", nested)).toEqual(["15:00", "Công việc", "15:00"]);
  const withoutName = [
    piece("09:00", "10:00", []),
    piece("10:00", "11:00", ["A"]),
    piece("11:00", "12:00", [], null),
  ];
  expect(nextAt("10:15", withoutName)).toEqual(["15:00", "Công việc", "15:00"]);
});

test("the next event may have the name of the one before it, or none", () => {
  const sameName = [piece("09:00", "10:30", ["A"]), piece("10:30", "12:00", ["A"])];
  expect(nextAt("09:30", sameName)).toEqual(["10:30", "A", "10:30"]);
  const withoutName = [
    piece("09:00", "10:30", ["A"]),
    piece("10:30", "11:00", ["A"], []),
    piece("11:00", "12:00", [], null),
  ];
  expect(nextAt("09:30", withoutName)).toEqual(["10:30", "Công việc", "10:30"]);
});

test("a personal event that goes on after a meeting does not start again", () => {
  const personal = (from: string, to: string) => ({ ...span(from, to), sourceId: "mau-ca-nhan" });
  const nextWith = (clock: string, meeting: ReturnType<typeof span>, isNamed: boolean) => {
    const errand = personal("10:00", "12:00");
    const busyTimes = [errand, meeting].map((time) => ({ ...time, title: null }));
    const namedTimes = isNamed ? [{ ...errand, titles: ["P"], starting: ["P"] }] : [];
    const sampleNow = at(`2026-12-25T${clock}:00`);
    const { next } = readWorkCard(health({ sampleNow, busyTimes, namedTimes }));
    return next && [next.time, next.name];
  };
  expect(nextWith("10:45", span("10:30", "11:00"), true)).toBeNull();
  expect(nextWith("10:45", span("10:30", "11:00"), false)).toEqual(["11:00", "Cá nhân"]);
  expect(nextWith("09:45", span("09:30", "10:30"), true)).toEqual(["10:30", "P"]);
});

test("without names, touching busy times still follow one another", () => {
  const busyTimes = [
    { ...span("09:00", "10:00"), title: null },
    { ...span("10:00", "11:00"), title: null },
  ];
  const card = readWorkCard(health({ sampleNow: at("2026-12-25T09:30:00"), busyTimes }));
  expect(card.next).toMatchObject({ time: "10:00", name: "Công việc" });
});

test("gives no total while only the personal calendar is read", () => {
  const calendars = sample.calendars.filter(({ label }) => label === "personal");
  expect(readWorkCard(health({ calendars })).day).toMatchObject({ aside: null });
});
