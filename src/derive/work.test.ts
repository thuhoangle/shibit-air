import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { planTonight } from "#app/derive/tonight.ts";
import { readWorkCard } from "#app/derive/today-work.ts";
import { readSlots, readWorkday, totalMinutes } from "#app/derive/work.ts";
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
  title: null,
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
  expect(day.events.map(({ label, isPast }) => [label, isPast])).toEqual([
    ["Họp 9:30–9:45", true],
    ["Họp 11:00–12:00", true],
    ["Họp 15:30–17:00", false],
    ["Việc cá nhân 17:30–18:15", false],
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
  expect(says(now("16:00"))).toBe("Bạn đang họp tới 17:00. Sau đó trống 30\u00a0phút.");
  expect(says(now("17:00"))).toBe("Bạn đang trống tới 17:30, đủ cho một việc nhỏ.");
  expect(says(now("17:30"))).toBe("Bạn đang có việc cá nhân tới 18:15. Sau đó hết lịch.");
  expect(says(now("18:15"))).toBe("Hôm nay hết họp rồi. Còn 15\u00a0phút, vừa để nghỉ một chút.");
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
    busy("14:30", "15:30"),
    busy("15:30", "16:00"),
  ]);
  expect(day.meetingMinutes).toBe(120);
  expect(day.events).toHaveLength(2);
  expect(day.headline).toBe("Đang họp tới 16:00");
});

test("widens the hours for early and late meetings, up to midnight", () => {
  const late = {
    sourceId: work.id,
    start: at(`${TODAY}T23:00`),
    end: at("2026-12-26T01:00"),
    title: null,
  };
  const day = now("22:00", [busy("07:30", "08:00"), late]);
  expect(day).toMatchObject({ start: 450, end: 1440, meetingMinutes: 90, state: "after-work" });
});

test("does not call busy time at the weekend a meeting", () => {
  const day = now("10:00", [busy("09:30", "11:00", "2026-12-26")], "2026-12-26");
  expect(day).toMatchObject({ state: "weekend", meetingMinutes: 0, freeSlot: null });
});

test("follows the calendars that are on", () => {
  const busyTimes = [busy("16:00", "17:00"), busy("15:00", "15:30", TODAY, personal.id)];
  expect(read({ busyTimes })).toMatchObject({ meetingMinutes: 60, freeSlot: { to: 900 } });
  const onlyPersonal = read({ busyTimes, calendars: withWork(work.connection, false) });
  expect(onlyPersonal).toMatchObject({ meetingMinutes: 0, freeSlot: { to: 900 } });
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
    expect(day.advice).toMatch(/lịch/);
  }
});

test("names a blocked or expired calendar and still uses the rest", () => {
  const busyTimes = [busy("15:00", "15:30", TODAY, personal.id)];
  const blocked = read({ busyTimes, calendars: withWork({ status: "blocked" }) });
  expect(blocked).toMatchObject({ isKnown: true, freeSlot: null, nextEvent: { start: 900 } });
  expect(blocked.problems).toEqual(["Công ty chưa cho phép đọc lịch, nên giờ họp có thể thiếu."]);
  const expired = read({ calendars: withWork(expiredSince("2026-12-23")) });
  expect(expired.meetingMinutes).toBe(165);
  expect(expired.problems).toEqual(["Lịch công ty cần đăng nhập lại. Giờ họp có thể đã cũ."]);
});

test("lists the slots in time order and starts on the one that matters now", () => {
  const { slots, firstId } = readSlots(read());
  expect(slots.map(({ name }) => name)).toEqual(["9:30", "11:00", "Trống", "15:30", "17:30"]);
  expect(firstId).toBe("free");
  expect(slots[1]).toMatchObject({ length: "1\u00a0giờ", detail: "11:00–12:00, đã xong" });
  expect(readSlots(now("11:30")).firstId).toBe("660");
  expect(readSlots(now("08:00")).firstId).toBe("570");
  expect(readSlots(now("19:00")).firstId).toBe("1050");
  expect(readSlots(now("19:00", []))).toEqual({ slots: [], firstId: null });
});

const readOn = (day: string) => read({ calendars: withWork(expiredSince(day)), busyTimes: [] });

test("knows nothing about today once the last read no longer reaches the end of it", () => {
  expect(readOn("2026-12-12").state).toBe("no-events");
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

const mine = (from: string, to: string) => busy(from, to, TODAY, personal.id);
const placed = ({ events }: ReturnType<typeof read>) =>
  events.map(({ kind, start, end }) => [kind, start / 60, end / 60]);

test("keeps only the part of a personal event that no meeting covers", () => {
  const around = now("09:00", [mine("14:00", "18:00"), busy("15:00", "16:00")]);
  expect(placed(around)).toEqual([
    ["personal", 14, 15],
    ["work", 15, 16],
    ["personal", 16, 18],
  ]);
  expect(around.meetingMinutes).toBe(60);
  expect(placed(now("09:00", [mine("15:00", "16:00"), busy("14:00", "16:00")]))).toEqual([
    ["work", 14, 16],
  ]);
  const twice = now("09:00", [
    mine("14:00", "15:00"),
    mine("14:30", "16:00"),
    busy("13:00", "14:15"),
    busy("15:30", "17:00"),
  ]);
  expect(placed(twice)).toEqual([
    ["work", 13, 14.25],
    ["personal", 14.25, 15.5],
    ["work", 15.5, 17],
  ]);
});

test("tells back-to-back events of different kinds apart", () => {
  const busyTimes = [busy("14:00", "15:00"), mine("15:00", "16:00"), busy("16:00", "17:00")];
  expect(says(now("14:30", busyTimes))).toBe("Bạn đang họp tới 15:00. Sau đó có việc cá nhân.");
  const personalNow = now("15:15", busyTimes);
  expect(personalNow).toMatchObject({
    state: "in-personal",
    freeSlot: null,
    headline: "Đang có việc cá nhân tới 16:00",
    advice: "Sau đó có họp.",
  });
  expect(readSlots(personalNow).slots[1]?.detail).toBe("15:00–16:00, đang bận");
});

test("never calls a personal event a meeting", () => {
  const busyTimes = [busy("10:00", "11:00"), mine("08:30", "09:00"), mine("19:00", "20:00")];
  const early = now("08:00", busyTimes);
  expect(says(early)).toBe("Việc cá nhân lúc 8:30. Hôm nay họp 1\u00a0giờ.");
  expect(says(now("08:45", busyTimes))).toBe(
    "Bạn đang có việc cá nhân tới 9:00. Sau đó trống 1\u00a0giờ.",
  );
  expect(says(now("18:45", busyTimes))).toBe("Hết giờ làm rồi. Việc cá nhân lúc 19:00.");
  expect(now("14:00", [mine("14:20", "15:00")]).headline).toBe(
    "Trống 20\u00a0phút tới việc cá nhân",
  );
  expect(says(now("16:00", [mine("14:20", "15:00")]))).toBe(
    "Hôm nay hết lịch rồi. Còn 2\u00a0giờ 30\u00a0phút, đủ cho một việc khó.",
  );
  expect(says(now("08:59", [mine("08:00", "08:30"), busy("10:00", "11:00")]))).toBe(
    "Buổi họp đầu tiên lúc 10:00. Hôm nay họp 1\u00a0giờ.",
  );
});

test("does not claim a day without meetings when only the personal calendar is read", () => {
  const off = { calendars: withWork(work.connection, false) };
  const alone = (clock: string, busyTimes: readonly BusyTime[]) =>
    read({ ...off, busyTimes, sampleNow: at(`${TODAY}T${clock}`) });
  const lunch = [mine("12:00", "13:00")];
  const days = [
    alone("08:00", lunch),
    alone("08:00", []),
    alone("14:00", lunch),
    alone("20:00", lunch),
  ];
  for (const day of days) expect(`${says(day)} ${day.advice}`).not.toMatch(/họp/i);
  expect(says(alone("08:00", lunch))).toBe("Việc cá nhân lúc 12:00. Hôm nay có 1 việc cá nhân.");
  expect(says(alone("14:00", []))).toContain("Hôm nay lịch cá nhân trống.");
});

test("does not deny meetings while one of two work calendars was never read", () => {
  const second = { ...work, id: "second", connection: { status: "blocked" as const } };
  const both = (clock: string, busyTimes: readonly BusyTime[] = []) =>
    read({ calendars: [work, second], busyTimes, sampleNow: at(`${TODAY}T${clock}`) });
  expect(says(both("08:00"))).toBe(
    "Hôm nay chưa thấy buổi họp nào. Có lịch chưa đọc được, nên chưa rõ lúc nào trống.",
  );
  expect(says(both("18:00"))).toBe(
    "Hôm nay chưa thấy buổi họp nào. Có lịch chưa đọc được, nên chưa rõ lúc nào trống.",
  );
  expect(says(both("20:00"))).toBe("Hết giờ làm rồi. Nghỉ ngơi thôi.");
  expect(says(both("08:00", [busy("10:00", "11:00")]))).toBe(
    "Buổi họp kế lúc 10:00. Hôm nay họp ít nhất 1\u00a0giờ.",
  );
});

const UNKNOWN = "Có lịch chưa đọc được, nên chưa rõ lúc nào trống.";
const meetings = [busy("10:00", "11:00"), busy("14:00", "15:00")];

test.each([
  ["09:30", `Buổi họp kế lúc 10:00. ${UNKNOWN}`],
  ["10:30", "Bạn đang họp tới 11:00. Buổi họp kế lúc 14:00."],
  ["14:30", "Bạn đang họp tới 15:00. Sau đó chưa rõ, vì có lịch chưa đọc được."],
  ["16:00", `Hôm nay chưa thấy buổi họp nào nữa. ${UNKNOWN}`],
  ["19:00", "Hết giờ làm rồi. Hôm nay bạn họp ít nhất 2\u00a0giờ."],
])("claims no free time at %s while a work calendar was never read", (clock, sentence) => {
  const second = { ...work, id: "second", connection: { status: "blocked" as const } };
  const day = read({
    calendars: [work, second],
    busyTimes: meetings,
    sampleNow: at(`${TODAY}T${clock}`),
  });
  expect(says(day)).toBe(sentence);
  expect(`${day.headline} ${day.advice}`).not.toMatch(/trống (tới|\d)|đủ cho|hết họp/i);
  expect(day).toMatchObject({ freeSlot: null, sleepNote: null });
  expect(readSlots(day).slots.map(({ kind }) => kind)).toEqual(["work", "work"]);
});

test.each([
  ["09:30", `Buổi họp kế lúc 10:00. ${UNKNOWN}`],
  ["14:30", "Bạn đang họp tới 15:00. Sau đó hết họp."],
  ["16:00", `Hôm nay hết họp rồi. ${UNKNOWN}`],
  ["19:00", "Hết giờ làm rồi. Hôm nay bạn họp 2\u00a0giờ."],
])(
  "keeps what is known of meetings at %s while a personal calendar is missing",
  (clock, sentence) => {
    const calendars = [{ ...personal, connection: { status: "blocked" as const } }, work];
    const day = read({ calendars, busyTimes: meetings, sampleNow: at(`${TODAY}T${clock}`) });
    expect(says(day)).toBe(sentence);
    expect(day.freeSlot).toBeNull();
  },
);

test("names a personal event that follows, and nothing after the last one", () => {
  const calendars = withWork({ status: "blocked" });
  const busyTimes = [mine("12:00", "13:00"), mine("13:00", "14:00"), mine("15:00", "16:00")];
  const sayAt = (clock: string) =>
    says(read({ calendars, busyTimes, sampleNow: at(`${TODAY}T${clock}`) }));
  expect(sayAt("12:30")).toBe("Bạn đang có việc cá nhân tới 14:00. Việc cá nhân lúc 15:00.");
  expect(sayAt("15:30")).toBe(
    "Bạn đang có việc cá nhân tới 16:00. Sau đó chưa rõ, vì có lịch chưa đọc được.",
  );
  expect(sayAt("17:00")).toBe(`Hôm nay chưa thấy việc nào nữa. ${UNKNOWN}`);
});

test("does not call the whole day free while the personal calendar was never read", () => {
  const calendars = [{ ...personal, connection: { status: "blocked" as const } }, work];
  expect(says(read({ calendars, busyTimes: [], sampleNow: at(`${TODAY}T08:00`) }))).toBe(
    "Hôm nay không có họp. Có lịch chưa đọc được, nên chưa rõ lúc nào trống.",
  );
});

test("says once what is the same for two calendars", () => {
  const failing = { status: "failing", lastSyncAt: at(`${TODAY}T10:00`) } as const;
  const twoWith = (connection: CalendarSource["connection"]) =>
    read({
      calendars: [
        { ...work, connection: failing },
        { ...work, id: "second", connection },
      ],
    }).problems;
  const stale = "Chưa đọc được lịch công ty mới nhất. Giờ họp có thể đã cũ.";
  expect(twoWith(failing)).toEqual([stale]);
  expect(twoWith(expiredSince("2026-12-23"))).toEqual([
    stale,
    "Lịch công ty cần đăng nhập lại. Giờ họp có thể đã cũ.",
  ]);
});

const problem = (connection: CalendarSource["connection"]) =>
  read({ calendars: [{ ...personal, connection }, work] }).problems[0];

test("names what may be missing after the calendar that has the problem", () => {
  expect(problem({ status: "blocked" })).toBe(
    "Lịch cá nhân chưa được phép đọc, nên giờ việc cá nhân có thể thiếu.",
  );
  expect(problem(expiredSince("2026-12-23"))).toBe(
    "Lịch cá nhân cần đăng nhập lại. Giờ việc cá nhân có thể đã cũ.",
  );
});

const titleOf = (busyTimes: readonly BusyTime[]) =>
  readSlots(now("09:00", busyTimes)).slots.find(({ kind }) => kind !== null)?.title;
const named = (from: string, to: string, title: string) => ({ ...busy(from, to), title });

test("keeps every name of joined events and does without one", () => {
  expect(titleOf([named("10:00", "11:00", "A"), named("10:30", "12:00", "B")])).toBe("A, B");
  expect(titleOf([named("10:00", "11:00", "A"), named("10:00", "11:00", "A")])).toBe("A");
  expect(titleOf([busy("10:00", "11:00"), named("10:30", "12:00", "B")])).toBe("B");
  expect(titleOf([busy("10:00", "11:00")])).toBeNull();
  expect(readSlots(read()).slots.at(-1)).toMatchObject({
    kind: "personal",
    title: "Khám răng",
    label: "Việc cá nhân 17:30–18:15, 45\u00a0phút: Khám răng",
  });
});

const piece = ({ sourceId, start, end }: BusyTime, ...titles: string[]) => ({
  sourceId,
  start,
  end,
  titles,
  starting: titles,
});

test("cutting busy time into named events changes the slots and nothing that is counted", () => {
  const leave = busy("00:00", "20:30", "2026-12-24", personal.id);
  const busyTimes = [busy("09:00", "11:00"), busy("17:00", "18:00", TODAY, personal.id), leave];
  const namedTimes = [
    piece(busy("09:00", "09:20"), "A"),
    piece(busy("09:20", "09:45")),
    piece(busy("09:45", "11:00"), "B"),
    piece(busy("17:00", "17:25", TODAY, personal.id), "C"),
    piece(busy("17:25", "18:00", TODAY, personal.id), "D"),
    piece({ ...leave, end: leave.start + 3_600_000 }, "Nghỉ phép"),
    piece({ ...leave, start: leave.start + 3_600_000 }, "E"),
  ];
  for (const clock of ["08:00", "09:10", "10:00", "12:00", "17:10", "19:00"]) {
    const change = { sampleNow: at(`${TODAY}T${clock}`), busyTimes };
    const { named: whole, ...before } = read(change);
    const { named: cut, ...after } = read({ ...change, namedTimes });
    expect(after).toEqual(before);
    expect([whole.length, cut.length]).toEqual([2, 5]);
    expect(totalMinutes(cut)).toBe(totalMinutes(whole));
    expect(planTonight(readHealth({ ...sample, ...change, namedTimes }, 0))).toEqual(
      planTonight(readHealth({ ...sample, ...change }, 0)),
    );
  }
  const { slots, firstId } = readSlots(
    read({ sampleNow: at(`${TODAY}T10:00`), busyTimes, namedTimes }),
  );
  expect(slots.map(({ name, title }) => [name, title])).toEqual([
    ["9:00", "A"],
    ["9:20", null],
    ["9:45", "B"],
    ["17:00", "C"],
    ["17:25", "D"],
  ]);
  expect(slots.find(({ id }) => id === firstId)?.title).toBe("B");
  const yesterday = read({ sampleNow: at("2026-12-24T12:00"), busyTimes, namedTimes });
  expect([yesterday.events, yesterday.named]).toEqual([[], []]);
});

const second = { ...work, id: "mau-cong-viec-2" };
const slotsAt = (clock: string, change: Partial<Snapshot>) =>
  readSlots(read({ sampleNow: at(`${TODAY}T${clock}`), ...change })).slots.flatMap(
    ({ kind, name, title }) => (kind ? [`${name} ${title}`] : []),
  );

test("overlapping calendars of one kind keep each named event apart", () => {
  const other = (from: string, to: string) => busy(from, to, TODAY, second.id);
  const change = {
    calendars: [personal, work, second],
    busyTimes: [busy("09:00", "11:00"), other("09:30", "10:30"), busy("15:00", "16:00")],
  };
  const namedTimes = [piece(busy("09:00", "10:00"), "A"), piece(busy("10:00", "11:00"), "B")];
  const known = [...namedTimes, piece(other("09:30", "10:30"), "C")];
  const cut = ["9:00 A", "9:30 A, C", "10:00 B, C", "10:30 B", "15:00 null"];
  expect(slotsAt("08:00", { ...change, namedTimes: known })).toEqual(cut);
  expect(slotsAt("08:00", { ...change, namedTimes })).toEqual([
    "9:00 A",
    "9:30 A",
    "10:00 B",
    "10:30 B",
    "15:00 null",
  ]);
  expect(slotsAt("08:00", change)).toEqual(["9:00 null", "15:00 null"]);

  const nextAt = (clock: string) => {
    const sampleNow = at(`${TODAY}T${clock}`);
    const { next } = readWorkCard(
      readHealth({ ...sample, ...change, namedTimes: known, sampleNow }, 0),
    );
    return [next?.time, next?.name];
  };
  expect(nextAt("09:15")).toEqual(["9:30", "C"]);
  expect(nextAt("09:45")).toEqual(["10:00", "B"]);
  expect(nextAt("10:15")).toEqual(["15:00", "Công việc"]);
  const day = read({ ...change, namedTimes: known });
  expect(totalMinutes(day.named)).toBe(totalMinutes(day.events));
});

test("a calendar never takes the names of another one", () => {
  const errand = busy("09:00", "12:00", TODAY, personal.id);
  const change = {
    busyTimes: [errand, busy("10:00", "11:00")],
    namedTimes: [piece(busy("10:00", "11:00"), "A")],
  };
  expect(slotsAt("08:00", change)).toEqual(["9:00 null", "10:00 A", "11:00 null"]);
});
