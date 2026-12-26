import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import {
  readDaysAhead,
  readHardTaskHint,
  readMeetingSleep,
  readMeetingWeek,
} from "#app/derive/work-week.ts";
import { createSample } from "#shared/sample.ts";
import type { BusyTime, Snapshot } from "#shared/snapshot.ts";
import { wholeNights } from "#app/test/whole-nights.ts";

const sample = createSample();
const at = (time: string) => Date.parse(`${time}:00+07:00`);
const [personal, work] = sample.calendars;
if (!personal || !work) throw new Error("the sample needs two calendars");

const health = (change: Partial<Snapshot> = {}) => readHealth({ ...sample, ...change }, 0);
const busy = (day: string, from: string, to: string, sourceId = work.id): BusyTime => ({
  sourceId,
  start: at(`${day}T${from}`),
  end: at(`${day}T${to}`),
  title: null,
});
const ahead = (busyTimes: readonly BusyTime[]) => readDaysAhead(health({ busyTimes }))?.days ?? [];
const titles = (busyTimes: readonly BusyTime[]) => ahead(busyTimes).map(({ title }) => title);

test("describes the next five weekdays by their free time", () => {
  const days = readDaysAhead(health());
  expect(days?.firstDate).toBe("2026-12-29");
  expect(days?.days.map(({ short, amount, title, text }) => [short, amount, title, text])).toEqual([
    ["T2", "2\u00a0giờ", "Thứ Hai họp 2\u00a0giờ", "Cả buổi chiều trống, hợp để làm việc khó."],
    [
      "T3",
      "5\u00a0giờ 15\u00a0phút",
      "Thứ Ba tuần sau họp nhiều nhất",
      "Thứ Tư nhẹ hơn, sáng trống 3 giờ.",
    ],
    [
      "T4",
      "1\u00a0giờ 30\u00a0phút",
      "Thứ Tư họp ít",
      "Sáng trống 3 giờ liền, để dành cho việc khó.",
    ],
    ["T5", "3\u00a0giờ", "Thứ Năm họp dồn buổi chiều", "Việc cần tập trung thì làm trước 13:00."],
    ["T6", "Trống", "Thứ Sáu không có họp", "Cả ngày trống."],
  ]);
});

test("names no busiest day when days are equal or empty", () => {
  expect(titles([]).every((title) => title.endsWith("không có họp"))).toBe(true);
  const equal = ["28", "29", "30", "31"].map((day) => busy(`2026-12-${day}`, "09:00", "10:00"));
  expect(titles(equal).join()).not.toContain("nhất");
});

test("says 'tuần sau' only for a day in the next calendar week", () => {
  const wednesday = { sampleNow: at("2026-12-23T10:00") };
  const busyTimes = [busy("2026-12-24", "09:00", "14:00"), busy("2026-12-28", "09:00", "10:00")];
  const days = readDaysAhead(health({ ...wednesday, busyTimes }))?.days;
  expect(days?.[0]?.title).toBe("Thứ Năm họp nhiều nhất");
  expect(days?.map(({ short }) => short)).toEqual(["T5", "T6", "T2", "T3", "T4"]);
});

test("says when a full day leaves no free hour", () => {
  const [monday] = ahead([
    busy("2026-12-28", "09:00", "12:00"),
    busy("2026-12-28", "13:00", "18:30"),
  ]);
  expect(monday?.text).toBe("Không có khoảng nào trống đủ một giờ.");
});

test("compares this week with the median of the four before it", () => {
  const week = readMeetingWeek(health());
  expect(week).toMatchObject({
    title: "Tuần này họp nhiều hơn 3\u00a0giờ",
    minutes: "14\u00a0giờ",
  });
  expect(week?.usual?.minutes).toBe("11\u00a0giờ");
  expect(week?.fill).toBeCloseTo(0.82);
});

test("does not compare weeks from before the calendar's first entry", () => {
  const recent = sample.busyTimes.filter(({ start }) => start >= at("2026-12-07T00:00"));
  const week = readMeetingWeek(health({ busyTimes: recent }));
  expect(week).toMatchObject({ title: "Tuần này họp 14\u00a0giờ", usual: null });
  expect(readMeetingWeek(health({ busyTimes: [] }))).toBeNull();
});

test("compares sleep before heavy meeting days with the other nights", () => {
  expect(readMeetingSleep(health())).toMatchObject({
    title: "Trước ngày họp nhiều, ngủ ít hơn",
    note: "6 ngày họp trên 3 giờ, so với 8 ngày khác.",
    heavy: { time: "6\u00a0giờ 27\u00a0phút" },
    other: { time: "6\u00a0giờ 54\u00a0phút" },
  });
});

const sleepWith = (extra: (date: string) => number) =>
  wholeNights(sample.sleep).map((session) => ({
    ...session,
    minutesAsleep: 400 + extra(session.id.replace("mau-", "")),
  }));

test("rewords the sleep comparison when it is small or reversed", () => {
  const heavy = new Set(["14", "15", "18", "21", "23", "24"].map((day) => `2026-12-${day}`));
  const title = (minutes: number) =>
    readMeetingSleep(health({ sleep: sleepWith((date) => (heavy.has(date) ? minutes : 0)) }))
      ?.title;
  expect(title(-9)).toBe("Trước ngày họp nhiều, ngủ như mọi khi");
  expect(title(30)).toBe("Trước ngày họp nhiều, ngủ nhiều hơn");
});

test("needs five nights in each group, without provisional ones", () => {
  const sleep = wholeNights(sample.sleep).map((session) =>
    ["mau-2026-12-14", "mau-2026-12-15"].includes(session.id)
      ? { ...session, processed: false }
      : session,
  );
  expect(readMeetingSleep(health({ sleep }))).toBeNull();
});

test("suggests a day for hard work only after a short night", () => {
  expect(readHardTaskHint(health())).toEqual({
    title: "Để việc khó cho chiều Thứ Hai",
    text: "Đêm qua bạn ngủ ít. Chiều Thứ Hai trống, và còn ba đêm để ngủ bù.",
  });
  const afterEmptyMonday = sample.busyTimes.filter(
    ({ start }) => start < at("2026-12-28T00:00") || start > at("2026-12-29T00:00"),
  );
  expect(readHardTaskHint(health({ busyTimes: afterEmptyMonday }))?.title).toBe(
    "Để việc khó cho sáng Thứ Tư",
  );
  const rested = wholeNights(sample.sleep).map((session) => ({ ...session, minutesAsleep: 435 }));
  expect(readHardTaskHint(health({ sleep: rested }))).toBeNull();
  const blocked = { ...work, connection: { status: "blocked" as const } };
  expect(readHardTaskHint(health({ calendars: [personal, blocked] }))).toBeNull();
});

test("shows nothing about meetings while no calendar can answer", () => {
  const off = health({ calendars: sample.calendars.map((item) => ({ ...item, isOn: false })) });
  for (const read of [readDaysAhead, readMeetingWeek, readMeetingSleep, readHardTaskHint]) {
    expect(read(off)).toBeNull();
  }
  const onlyPersonal = health({ calendars: [personal, { ...work, isOn: false }] });
  for (const read of [readDaysAhead, readMeetingWeek, readMeetingSleep, readHardTaskHint]) {
    expect(read(onlyPersonal)).toBeNull();
  }
});

const expiredOn = (day: string, busyTimes = sample.busyTimes) => {
  const connection = { status: "sign-in-expired" as const, lastSyncAt: at(`${day}T10:00`) };
  return health({ calendars: [personal, { ...work, connection }], busyTimes });
};

test("keeps coming days after the last read apart from days without meetings", () => {
  const coming = readDaysAhead(expiredOn("2026-12-16"));
  expect(coming?.firstDate).toBe("2026-12-29");
  expect(coming?.days.map(({ amount, title, text }) => [amount, title, text])).toEqual([
    ["2\u00a0giờ", "Thứ Hai họp 2\u00a0giờ", "Cả buổi chiều trống, hợp để làm việc khó."],
    [
      "5\u00a0giờ 15\u00a0phút",
      "Thứ Ba họp 5\u00a0giờ 15\u00a0phút",
      "Trống từ 16:30 đến 18:30, hợp để làm việc khó.",
    ],
    ["Chưa rõ", "Thứ Tư chưa rõ giờ họp", "App chưa đọc được lịch của ngày này."],
    ["Chưa rõ", "Thứ Năm chưa rõ giờ họp", "App chưa đọc được lịch của ngày này."],
    ["Chưa rõ", "Thứ Sáu chưa rõ giờ họp", "App chưa đọc được lịch của ngày này."],
  ]);
});

test("still shows a day first when none of the coming days was read", () => {
  const coming = readDaysAhead(expiredOn("2026-12-12"));
  expect(coming?.firstDate).toBe("2026-12-28");
  expect(coming?.days.every(({ amount }) => amount === "Chưa rõ")).toBe(true);
});

test("sums up a week only when the last read reaches its Friday", () => {
  const tuesday = { sampleNow: at("2026-12-22T10:00") };
  const weekFor = (day: string) =>
    readMeetingWeek(readHealth({ ...expiredOn(day).snapshot, ...tuesday }, 0));
  expect(weekFor("2026-12-12")).not.toBeNull();
  expect(weekFor("2026-12-11")).toBeNull();
});

const mine = (day: string, from: string, to: string) => busy(day, from, to, personal.id);

test("personal time never counts as meetings but does take free time", () => {
  const past = ["2026-11-02", "2026-11-23", "2026-12-14", "2026-12-16", "2026-12-22"];
  const busyTimes = [...sample.busyTimes, ...past.map((day) => mine(day, "06:00", "11:00"))];
  const [plain, mixed] = [health(), health({ busyTimes })];
  expect(readMeetingWeek(mixed)).toEqual(readMeetingWeek(plain));
  expect(readMeetingSleep(mixed)).toEqual(readMeetingSleep(plain));

  const [monday, tuesday] = ahead([
    mine("2026-12-28", "13:00", "18:30"),
    mine("2026-12-29", "09:00", "18:30"),
  ]);
  expect(monday).toMatchObject({
    amount: "0\u00a0giờ",
    title: "Thứ Hai không có họp",
    text: "Sáng trống 3 giờ liền, để dành cho việc khó.",
  });
  expect(tuesday?.text).toBe("Không có khoảng nào trống đủ một giờ.");
});

test("an old personal event does not turn weeks before the work calendar into empty ones", () => {
  const recent = sample.busyTimes.filter(({ start }) => start >= at("2026-12-07T00:00"));
  const busyTimes = [mine("2026-10-05", "08:00", "09:00"), ...recent];
  expect(readMeetingWeek(health({ busyTimes }))?.usual).toBeNull();
});
