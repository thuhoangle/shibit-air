import { expect, test } from "vitest";
import { connectionCard, connectionNotice, outdatedSince } from "#app/derive/connection.ts";
import { type MissedRead, readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { sleepView } from "#app/derive/settings.ts";
import { readMoveCard } from "#app/derive/today-move.ts";
import { adviceSentence } from "#app/derive/today.ts";
import { createSample } from "#shared/sample.ts";
import type { Connection, Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const at = (time: string) => Date.parse(`2026-12-${time}:00+07:00`);
const withConnection = (healthConnection: Connection, missedRead: MissedRead | null = null) =>
  readHealth({ ...sample, healthConnection }, 0, missedRead);
const expired = (time: string) =>
  withConnection({ status: "sign-in-expired", lastSyncAt: at(time) });
const withSnapshot = (change: Partial<Snapshot>) => readHealth({ ...sample, ...change }, 0);

test("fresh numbers need no card, line or time", () => {
  const health = withSnapshot({});
  expect(connectionCard(health)).toBeNull();
  expect(connectionNotice(health, false)).toBeNull();
  expect(outdatedSince(health)).toBeNull();
});

test("an expired Google sign-in dates the numbers and offers to connect again", () => {
  const health = expired("25T13:05");
  expect(connectionCard(health)).toEqual({
    title: "Google đã hết hạn đăng nhập",
    note: "Bạn đang xem số lưu lúc 13:05 hôm nay. Liên kết lại thì số cũ vẫn còn.",
    action: { label: "Liên kết lại Google", href: "/api/connect/health" },
  });
  expect(plainText(adviceSentence(health))).toContain("tới 13:05 còn 3.788 bước là đủ.");
  expect(readMoveCard(health)?.note).toBe("Tới 13:05, còn 7 phút");
});

test("numbers from another day carry their date and no time of today", () => {
  const health = expired("24T21:30");
  expect(connectionCard(health)?.note).toContain("lúc 21:30 ngày 24/12.");
  expect(outdatedSince(health)).toBeNull();
});

test("claims no saved numbers when none was ever read", () => {
  const health = withConnection({ status: "never-connected" }, "offline");
  expect(connectionCard(health)?.note).toBe("Có mạng lại, app tự cập nhật.");
});

test("a lost network comes before an expired sign-in, which needs one", () => {
  const connection = { status: "sign-in-expired", lastSyncAt: at("25T13:05") } as const;
  const health = withConnection(connection, "offline");
  expect(connectionCard(health)).toMatchObject({ title: "Đang mất mạng", action: null });
  expect(connectionNotice(health, false)?.isForSettings).toBe(false);
});

test("an unread tomorrow is not called free of early events", () => {
  const [calendar] = sample.calendars;
  if (!calendar) throw new Error("the sample has no calendar");
  const connection = { status: "sign-in-expired", lastSyncAt: null } as const;
  const health = withSnapshot({ calendars: [{ ...calendar, connection }], busyTimes: [] });
  expect(sleepView(health).reason).toBe("Giờ dậy quen");
  expect(plainText(adviceSentence(health))).toContain("vì app chưa đọc được lịch.");
});

test.each([
  ["another calendar was read", true, "vì app chưa đọc được hết lịch."],
  ["the calendar that was read is off", false, "vì app chưa đọc được lịch."],
])("one blocked calendar while %s", (_, isOn, words) => {
  const [calendar] = sample.calendars;
  if (!calendar) throw new Error("the sample has no calendar");
  const blocked = { status: "blocked" } as const;
  const calendars = [
    { ...calendar, isOn },
    { ...calendar, id: "blocked", isOn: true, connection: blocked },
  ];
  const health = withSnapshot({ calendars, busyTimes: [] });
  expect(plainText(adviceSentence(health))).toContain(words);
  expect(sleepView(health).reason).toBe("Giờ dậy quen");
});
