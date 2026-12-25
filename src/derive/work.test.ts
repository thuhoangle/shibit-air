import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { readSlots, readWorkday } from "#app/derive/work.ts";
import { createSample } from "#shared/sample.ts";
import type { BusyTime, CalendarSource, Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const at = (time: string) => Date.parse(`${time}:00+07:00`);
const TODAY = "2026-12-25";
const [personal, work] = sample.calendars;
if (!personal || !work) throw new Error("the sample needs two calendars");

const read = (change: Partial<Snapshot> = {}) =>
  readWorkday(readHealth({ ...sample, ...change }, 0));
const busy = (from: string, to: string, day = TODAY, sourceId = work.id): BusyTime => ({
  sourceId,
  start: at(`${day}T${from}`),
  end: at(`${day}T${to}`),
});
const now = (clock: string, busyTimes = sample.busyTimes, day = TODAY) =>
  read({ sampleNow: at(`${day}T${clock}`), busyTimes });
const says = (day: ReturnType<typeof read>) => plainText(day.sentence);
const withWork = (connection: CalendarSource["connection"], isOn = true) => [
  personal,
  { ...work, isOn, connection },
];

const expiredSince = (day: string) =>
  ({ status: "sign-in-expired", lastSyncAt: at(`${day}T10:00`) }) as const;

test("describes the free slot the mockup shows", () => {
  const day = read();
  expect(day).toMatchObject({
    state: "free",
    start: 540,
    end: 1110,
    meetingMinutes: 165,
    freeSlot: { from: 852, to: 930 },
    headline: "Trống 1\u00a0giờ 18\u00a0phút tới buổi họp kế",
    advice: "Đủ cho một việc khó.",
    sleepNote: "Đêm qua ngủ ít, nên làm một việc thôi.",
    problems: [],
  });
  expect(says(day)).toBe("Bạn đang trống tới 15:30, đủ cho một việc khó.");
  expect(day.meetings.map(({ label, isPast }) => [label, isPast])).toEqual([
    ["Họp 9:30–9:45", true],
    ["Họp 11:00–12:00", true],
    ["Họp 15:30–17:00", false],
  ]);
});

test("scales the advice to the time left", () => {
  expect(now("14:30").advice).toBe("Đủ cho một việc khó.");
  expect(now("14:31").advice).toBe("Đủ cho một việc nhỏ.");
  expect(now("15:05").advice).toBe("Đủ cho một việc nhỏ.");
  const short = now("15:06");
  expect(short.advice).toBe("Vừa để nghỉ một chút.");
  expect(short.sleepNote).toBeNull();
});

test("follows the day from before work to after it", () => {
  expect(now("08:00")).toMatchObject({ state: "before-work", freeSlot: null });
  expect(now("09:00").state).toBe("free");
  expect(says(now("11:00"))).toBe("Bạn đang họp tới 12:00. Sau đó trống 3\u00a0giờ 30\u00a0phút.");
  expect(now("12:00").state).toBe("free");
  expect(says(now("16:00"))).toBe("Bạn đang họp tới 17:00. Sau đó hết họp.");
  expect(says(now("17:00"))).toBe(
    "Hôm nay hết họp rồi. Còn 1\u00a0giờ 30\u00a0phút, đủ cho một việc khó.",
  );
  expect(now("18:30")).toMatchObject({
    state: "after-work",
    advice: "Hôm nay bạn họp 2\u00a0giờ 45\u00a0phút.",
  });
});

test("says when a weekday has no meetings, before, during and after work", () => {
  expect(says(now("08:00", []))).toBe("Hôm nay không có họp. Cả ngày trống, hợp để làm việc khó.");
  expect(says(now("18:00", []))).toBe(
    "Hôm nay không có họp. Còn 30\u00a0phút, đủ cho một việc nhỏ.",
  );
  expect(says(now("20:00", []))).toBe("Hết giờ làm rồi. Hôm nay bạn không có họp.");
});

test("counts overlapping meetings once and treats back-to-back ones as one stretch", () => {
  const day = now("14:30", [
    busy("14:00", "15:00"),
    busy("14:30", "15:30", TODAY, personal.id),
    busy("15:30", "16:00"),
  ]);
  expect(day.meetingMinutes).toBe(120);
  expect(day.meetings).toHaveLength(2);
  expect(day.headline).toBe("Đang họp tới 16:00");
});

test("widens the hours for early and late meetings, up to midnight", () => {
  const late = { sourceId: work.id, start: at(`${TODAY}T23:00`), end: at("2026-12-26T01:00") };
  const day = now("22:00", [busy("07:30", "08:00"), late]);
  expect(day).toMatchObject({ start: 450, end: 1440, meetingMinutes: 90, state: "after-work" });
});

test("does not call busy time at the weekend a meeting", () => {
  const day = now("10:00", [busy("09:30", "11:00", "2026-12-26")], "2026-12-26");
  expect(day).toMatchObject({ state: "weekend", meetingMinutes: 0, freeSlot: null });
});

test("follows the calendars that are on", () => {
  const busyTimes = [busy("16:00", "17:00"), busy("15:00", "15:30", TODAY, personal.id)];
  expect(read({ busyTimes }).meetingMinutes).toBe(90);
  const onlyPersonal = read({ busyTimes, calendars: withWork(work.connection, false) });
  expect(onlyPersonal).toMatchObject({ meetingMinutes: 30, freeSlot: { to: 900 } });
  const onlyWork = read({ busyTimes, calendars: [{ ...personal, isOn: false }, work] });
  expect(onlyWork).toMatchObject({ meetingMinutes: 60, freeSlot: { to: 960 } });
});

test("tells not connected, all off and never read apart", () => {
  const never = { status: "failing", lastSyncAt: null } as const;
  const none = read({ calendars: [] });
  const off = read({ calendars: sample.calendars.map((item) => ({ ...item, isOn: false })) });
  const unread = read({ calendars: [{ ...work, connection: never }] });
  expect(none.state).toBe("not-connected");
  expect(off.state).toBe("all-off");
  expect(unread.state).toBe("unreadable");
  for (const day of [none, off, unread]) {
    expect(day).toMatchObject({
      isKnown: false,
      meetingMinutes: 0,
      freeSlot: null,
      sleepNote: null,
    });
    expect(day.advice).toContain("Cài đặt");
  }
});

test("names a blocked or expired calendar and still uses the rest", () => {
  const busyTimes = [busy("15:00", "15:30", TODAY, personal.id)];
  const blocked = read({ busyTimes, calendars: withWork({ status: "blocked" }) });
  expect(blocked).toMatchObject({ isKnown: true, meetingMinutes: 30 });
  expect(blocked.problems).toEqual(["Công ty chưa cho phép đọc lịch, nên giờ họp có thể thiếu."]);
  const expired = read({ calendars: withWork(expiredSince("2026-12-23")) });
  expect(expired.meetingMinutes).toBe(165);
  expect(expired.problems).toEqual(["Lịch công ty cần đăng nhập lại. Giờ họp có thể đã cũ."]);
});

test("lists the slots in time order and starts on the one that matters now", () => {
  const { slots, firstId } = readSlots(read());
  expect(slots.map(({ name }) => name)).toEqual(["9:30", "11:00", "Trống", "15:30"]);
  expect(firstId).toBe("free");
  expect(slots[1]).toMatchObject({ length: "1\u00a0giờ", detail: "11:00–12:00, đã xong" });
  expect(readSlots(now("11:30")).firstId).toBe("660");
  expect(readSlots(now("08:00")).firstId).toBe("570");
  expect(readSlots(now("19:00")).firstId).toBe("930");
  expect(readSlots(now("19:00", []))).toEqual({ slots: [], firstId: null });
});

const readOn = (day: string) => read({ calendars: withWork(expiredSince(day)), busyTimes: [] });

test("knows nothing about today once the last read no longer reaches the end of it", () => {
  expect(readOn("2026-12-12").state).toBe("no-meetings");
  for (const day of ["2026-12-11", "2026-12-05"]) {
    const workday = readOn(day);
    expect(workday).toMatchObject({ state: "unreadable", isKnown: false, freeSlot: null });
    expect(says(workday)).not.toContain("không có họp");
    expect(workday.problems).toEqual([
      "Lịch công ty cần đăng nhập lại. App chưa biết giờ họp hôm nay.",
    ]);
  }
});

test("suggests work only within working hours, whatever the hours drawn", () => {
  const overnight = { ...busy("00:00", "01:00"), start: at("2026-12-24T23:00") };
  const night = now("03:00", [overnight, busy("10:00", "11:00")]);
  expect(night).toMatchObject({ state: "before-work", start: 0, freeSlot: null, sleepNote: null });
  expect(says(night)).toBe("Buổi họp kế lúc 10:00. Hôm nay họp 2\u00a0giờ.");
  expect(says(now("03:00", [overnight]))).toBe(
    "Hôm nay hết họp rồi. Cả ngày trống, hợp để làm việc khó.",
  );
  const evening = now("19:00", [busy("22:00", "23:00")]);
  expect(evening).toMatchObject({ state: "after-work", end: 1380, freeSlot: null });
  expect(says(evening)).toBe("Hết giờ làm rồi. Buổi họp kế lúc 22:00.");
});

test("ends the free slot with the working day when the next meeting is later", () => {
  const day = now("17:00", [busy("22:00", "23:00")]);
  expect(day).toMatchObject({
    state: "free",
    freeSlot: { from: 1020, to: 1110 },
    headline: "Trống 1\u00a0giờ 30\u00a0phút tới hết giờ làm",
  });
  expect(says(day)).toBe("Bạn đang trống tới 18:30, đủ cho một việc khó.");
});

test("keeps the real start and end of a meeting that crosses midnight", () => {
  const late = { ...busy("23:00", "23:30", "2026-12-23"), end: at("2026-12-24T01:00") };
  const before = now("23:30", [late], "2026-12-23");
  expect(before).toMatchObject({ state: "in-meeting", end: 1440, meetingMinutes: 60 });
  expect(before.headline).toBe("Đang họp tới 1:00");
  expect(says(before)).toBe("Bạn đang họp tới 1:00. Buổi này kéo sang ngày mai.");
  const after = now("00:30", [late], "2026-12-24");
  expect(after).toMatchObject({ state: "in-meeting", start: 0, meetingMinutes: 60 });
  expect(says(after)).toBe("Bạn đang họp tới 1:00. Sau đó hết họp.");
  for (const [day, start, end] of [
    [before, 1380, 1440],
    [after, 0, 60],
  ] as const) {
    expect(readSlots(day).slots).toMatchObject([
      {
        start,
        end,
        name: "23:00",
        length: "2\u00a0giờ",
        detail: "23:00–1:00, đang họp",
        label: "Họp 23:00–1:00, 2\u00a0giờ, đang họp",
      },
    ]);
  }
});

test("follows back-to-back meetings into the next day", () => {
  const late = { ...busy("23:00", "23:30"), end: at("2026-12-26T01:00") };
  const day = now("22:30", [busy("22:00", "23:00"), late]);
  expect(says(day)).toBe("Bạn đang họp tới 1:00. Buổi này kéo sang ngày mai.");
});
