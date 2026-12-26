import { describe, expect, test } from "vitest";
import { readDataFreshness } from "#app/derive/data-freshness.ts";
import { readHealth } from "#app/derive/health.ts";
import { createSample } from "#shared/sample.ts";
import type { CalendarSource, Connection, Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const now = sample.sampleNow ?? 0;
const HOUR = 3_600_000;
const FRESH = { status: "ok", lastSyncAt: now } as const;

const work = (connection: CalendarSource["connection"], isOn = true): CalendarSource => ({
  id: "lich",
  label: "work",
  isOn,
  connection,
  areNamesAllowed: true,
});
const card = (healthConnection: Connection, calendars: readonly CalendarSource[] = []) =>
  readDataFreshness(readHealth({ ...sample, healthConnection, calendars }, 0));

test("everything fresh shows the older of the times", () => {
  expect(card(FRESH, [work({ status: "ok", lastSyncAt: now - HOUR })])).toEqual({
    title: "Dữ liệu mới lúc 13:12",
    note: "Từ Google Health và Google Calendar. Vòng gửi số qua app Google Health trên iPhone.",
    needsSettings: false,
  });
});

test("says when no calendar is connected and when all are off", () => {
  expect(card(FRESH).note).toMatch(/^Từ Google Health\. Chưa liên kết lịch nào\./);
  const off = card(FRESH, [work({ status: "blocked" }, false)]);
  expect(off).toMatchObject({ title: "Dữ liệu mới lúc 14:12", needsSettings: false });
  expect(off.note).toMatch(/^Từ Google Health\. Các lịch đang tắt\./);
});

test("stale data names the day and what to do", () => {
  const { title, note } = card({ status: "ok", lastSyncAt: now - 24 * HOUR });
  expect(title).toBe("Có nguồn cần xem lại");
  expect(note).toContain("Google Health lấy số lần cuối lúc 14:12 ngày 24/12.");
  expect(note).toContain("Mở app Google Health");
});

test("never connected and expired send the user to Cài đặt", () => {
  expect(card({ status: "never-connected" })).toMatchObject({
    title: "Chưa liên kết Google Health",
    needsSettings: true,
  });
  const expired = card({ status: "sign-in-expired", lastSyncAt: null });
  expect(expired.needsSettings).toBe(true);
  expect(expired.note).toBe(
    "Google Health đã hết hạn đăng nhập, chưa lấy được số nào. Chưa liên kết lịch nào. Mở Cài đặt để liên kết lại.",
  );
});

test("a failing or blocked calendar says so", () => {
  const failing = card(FRESH, [work({ status: "failing", lastSyncAt: now - HOUR })]);
  expect(failing.note).toContain("Lịch công ty bị lỗi lần gần nhất, lấy số lần cuối lúc 13:12.");
  expect(failing.needsSettings).toBe(false);
  expect(card(FRESH, [work({ status: "blocked" })]).note).toContain("bị công ty chặn");
});

const upTo = (last: string) => ({
  sleep: sample.sleep.filter(({ id }) => id.slice(4, 14) <= last),
  daily: {
    hrv: sample.daily.hrv.filter(({ date }) => date <= last),
    restingHeartRate: sample.daily.restingHeartRate.filter(({ date }) => date <= last),
    breathingRate: sample.daily.breathingRate.filter(({ date }) => date <= last),
    sleepTemperature: sample.daily.sleepTemperature.filter(({ date }) => date <= last),
  },
});
const read = (change: Partial<Snapshot>) =>
  readDataFreshness(readHealth({ ...sample, ...change }, 0));

const titleAt = (time: string) => {
  const sampleNow = Date.parse(`2026-12-25T${time}:00+07:00`);
  const connection = { status: "ok", lastSyncAt: sampleNow } as const;
  return read({ ...upTo("2026-12-24"), sampleNow, healthConnection: connection }).title;
};

describe("a sync that brought no new night", () => {
  test("names the newest night instead of calling the data new", () => {
    expect(read(upTo("2026-12-16"))).toEqual({
      title: "Đêm gần nhất có số là sáng 16/12",
      note:
        "App lấy số lần cuối lúc 14:12 mà chưa thấy đêm nào mới hơn. " +
        "Nếu có đeo vòng khi ngủ, mở app Google Health trên iPhone để vòng gửi số.",
      needsSettings: false,
    });
  });

  test("no night at all", () => {
    const { title, note } = read(upTo("2026-01-01"));
    expect(title).toBe("Chưa có số của đêm nào");
    expect(note).toMatch(/^App lấy số lần cuối lúc 14:12 mà chưa thấy đêm nào\. /);
  });

  test("one reading from last night is enough", () => {
    expect(read({ sleep: upTo("2026-12-16").sleep }).title).toBe("Dữ liệu mới lúc 14:12");
  });

  test("last night is not expected before the usual wake time", () => {
    expect(titleAt("08:59")).toMatch(/^Dữ liệu mới lúc/);
    expect(titleAt("09:00")).toBe("Đêm gần nhất có số là sáng 24/12");
  });

  test("another source with a problem does not hide it", () => {
    const calendars = [work({ status: "blocked" })];
    const { title, note } = read({ ...upTo("2026-12-16"), calendars });
    expect(title).toBe("Có nguồn cần xem lại");
    expect(note).toBe(
      "Google Health lấy số lần cuối lúc 14:12. Lịch công ty bị công ty chặn. " +
        "Đêm gần nhất có số là sáng 16/12. " +
        "Nếu có đeo vòng khi ngủ, mở app Google Health trên iPhone để vòng gửi số.",
    );
  });
});
