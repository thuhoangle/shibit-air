import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { mergeSpans, readSchedule } from "#app/derive/schedule.ts";
import { planTonight } from "#app/derive/tonight.ts";
import { clockTime } from "#shared/format.ts";
import { createSample } from "#shared/sample.ts";
import type { CalendarLabel, Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const at = (time: string) => Date.parse(`${time}:00+07:00`);
const read = (change: Partial<Snapshot>) => readHealth({ ...sample, ...change }, 0);
const only = (label: CalendarLabel) =>
  read({ calendars: sample.calendars.map((item) => ({ ...item, isOn: item.label === label })) });
const [first] = sample.calendars;
if (!first) throw new Error("the sample has no calendar");

test("merges overlaps from two calendars but keeps back-to-back times apart", () => {
  expect(
    mergeSpans([
      { start: 30, end: 40 },
      { start: 0, end: 10 },
      { start: 5, end: 20 },
      { start: 6, end: 8 },
      { start: 20, end: 25 },
    ]),
  ).toEqual([
    { start: 0, end: 20 },
    { start: 20, end: 25 },
    { start: 30, end: 40 },
  ]);
});

test("a personal time at 8:00 sets tonight's bedtime only while that calendar is on", () => {
  expect(clockTime(planTonight(read({})).bedtime)).toBe("0:15");
  expect(clockTime(planTonight(only("personal")).bedtime)).toBe("0:15");
  expect(clockTime(planTonight(only("work")).bedtime)).toBe("1:45");
});

test("tells no calendar from every calendar switched off", () => {
  expect(readSchedule(read({ calendars: [] }))).toMatchObject({ status: "not-connected" });
  const off = sample.calendars.map((item) => ({ ...item, isOn: false }));
  expect(readSchedule(read({ calendars: off }))).toMatchObject({ status: "all-off", busy: [] });
});

test("names a blocked calendar and keeps using the others", () => {
  const calendars = sample.calendars.map((item) =>
    item.label === "work" ? { ...item, connection: { status: "blocked" as const } } : item,
  );
  const schedule = readSchedule(read({ calendars }));
  expect(schedule.problems.map(({ label }) => label)).toEqual(["work"]);
  expect(schedule.status).toBe("ok");
});

test("leaves out whole days and unknown calendars", () => {
  const busyTimes = [
    { sourceId: first.id, start: at("2026-12-26T00:00"), end: at("2026-12-27T00:00"), title: null },
    {
      sourceId: "khong-co",
      start: at("2026-12-26T07:00"),
      end: at("2026-12-26T08:00"),
      title: null,
    },
    {
      sourceId: first.id,
      start: at("2026-12-26T09:00"),
      end: at("2026-12-26T10:00"),
      title: "Việc A",
    },
  ];
  expect(readSchedule(read({ busyTimes })).busy).toEqual([
    { start: at("2026-12-26T09:00"), end: at("2026-12-26T10:00") },
  ]);
});

test("leaves out a whole day of leave while the phone is in another time zone", () => {
  const leave = {
    sourceId: first.id,
    start: at("2026-12-25T00:00"),
    end: at("2026-12-26T00:00"),
    title: null,
  };
  for (const timeZone of ["Asia/Ho_Chi_Minh", "Asia/Tokyo", "America/New_York"]) {
    expect(readSchedule(read({ busyTimes: [leave], timeZone })).busy).toEqual([]);
  }
});

test("takes a busy stretch of 20 hours or more for a whole day", () => {
  const start = at("2026-12-25T01:00");
  const lasting = (minutes: number) =>
    readSchedule(
      read({
        busyTimes: [{ sourceId: first.id, start, end: start + minutes * 60_000, title: null }],
      }),
    ).busy;
  expect(lasting(20 * 60)).toEqual([]);
  expect(lasting(20 * 60 - 1)).toHaveLength(1);
});

test("what sets bedtimes and notices holds times only", () => {
  const { busy } = readSchedule(read({}));
  expect(new Set(busy.flatMap((span) => Object.keys(span)))).toEqual(new Set(["start", "end"]));
});
