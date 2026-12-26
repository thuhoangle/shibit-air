import { expect, test } from "vitest";
import { calendarsView, connectError, healthRow } from "#app/derive/calendars.ts";
import { readHealth } from "#app/derive/health.ts";
import { createSample } from "#shared/sample.ts";
import type { CalendarSource, Snapshot } from "#shared/snapshot.ts";

const NOW = createSample().sampleNow ?? 0;
const HOUR = 3_600_000;
const healthWith = (change: Partial<Snapshot>) =>
  readHealth({ ...createSample(), source: "real", ...change }, 0);
const calendar = (change: Partial<CalendarSource> = {}): CalendarSource => ({
  id: "a",
  label: "personal",
  isOn: true,
  connection: { status: "ok", lastSyncAt: NOW },
  areNamesAllowed: true,
  ...change,
});
const viewOf = (...calendars: CalendarSource[]) => calendarsView(healthWith({ calendars }));

test("offers both calendars when none is connected", () => {
  const view = viewOf();
  expect(view.rows).toEqual([]);
  expect(view.summary).toContain("Chưa liên kết lịch nào");
  expect(view.connect).toEqual([
    { label: "Liên kết lịch cá nhân", href: "/api/connect/calendar?label=personal" },
    { label: "Liên kết lịch công ty", href: "/api/connect/calendar?label=work" },
  ]);
});

test("numbers calendars only when they share a label", () => {
  const view = viewOf(calendar(), calendar({ id: "b", label: "work" }), calendar({ id: "c" }));
  expect(view.rows.map(({ name }) => name)).toEqual([
    "Lịch cá nhân 1",
    "Lịch công ty",
    "Lịch cá nhân 2",
  ]);
  expect(view.summary).toBe("Đang đọc 3 lịch, gộp thành một lịch chung.");
});

test("sums up which calendars are read", () => {
  const work = calendar({ id: "b", label: "work" });
  expect(viewOf(calendar(), work).summary).toContain("cả hai");
  expect(viewOf(calendar({ isOn: false }), work).summary).toContain("Chỉ đọc lịch công ty");
  expect(viewOf(calendar(), { ...work, isOn: false }).summary).toContain("Chỉ đọc lịch cá nhân");
  expect(viewOf(calendar({ isOn: false })).summary).toContain("giờ dậy quen");
});

test("shows a blocked calendar as off, with nothing to reconnect", () => {
  const view = viewOf(calendar({ label: "work", connection: { status: "blocked" } }));
  expect(view.rows[0]).toMatchObject({
    isOn: false,
    isBlocked: true,
    reconnect: null,
    state: "Công ty chưa cho phép",
  });
  expect(view.summary).toContain("Chưa đọc lịch nào");
});

test("offers to sign in again when the sign-in expired or reading fails", () => {
  for (const status of ["sign-in-expired", "failing"] as const) {
    const [row] = viewOf(calendar({ id: "a b", connection: { status, lastSyncAt: null } })).rows;
    expect(row?.reconnect?.href).toBe("/api/connect/calendar?id=a+b");
    expect(viewOf(calendar({ connection: { status, lastSyncAt: null } })).summary).toContain(
      "giờ đã lưu",
    );
  }
  expect(viewOf(calendar()).rows[0]).toMatchObject({ reconnect: null, state: "Đọc lúc 14:12" });
});

test("says when a calendar gives busy times only, and offers to allow names", () => {
  const [row] = viewOf(calendar({ areNamesAllowed: false })).rows;
  expect(row).toMatchObject({
    state: "Đọc lúc 14:12, chỉ giờ bận",
    reconnect: { label: "Hiện tên việc", href: "/api/connect/calendar?id=a" },
  });
  const claims = [
    calendar({ areNamesAllowed: null }),
    calendar({ areNamesAllowed: false, isOn: false }),
  ].map((item) => viewOf(item).rows[0]);
  expect(claims).toMatchObject([
    { state: "Đọc lúc 14:12", reconnect: null },
    { state: "Đang tắt", reconnect: null },
  ]);
});

test("has nothing to connect or disconnect in the sample", () => {
  const view = calendarsView(healthWith({ source: "sample" }));
  expect(view.connect).toEqual([]);
  expect(view.rows.some(({ canDisconnect, reconnect }) => canDisconnect || reconnect)).toBe(false);
  const health = healthWith({ source: "sample", healthConnection: { status: "never-connected" } });
  expect(healthRow(health)).toMatchObject({ title: "Đây là số liệu mẫu", connect: null });
});

const row = (healthConnection: Snapshot["healthConnection"]) =>
  healthRow(healthWith({ healthConnection }));
const syncedAt = (lastSyncAt: number) => row({ status: "ok", lastSyncAt });

test("dates the last sync when it was not today", () => {
  expect(syncedAt(NOW).title).toBe("Dữ liệu mới lúc 14:12");
  expect(syncedAt(NOW - 24 * HOUR).title).toBe("Dữ liệu mới lúc 14:12, 24/12");
  expect(syncedAt(NOW - 24 * HOUR).connect).toBeNull();
});

test("names each Google Health state", () => {
  expect(row({ status: "never-connected" })).toMatchObject({
    title: "Chưa có dữ liệu",
    state: "Chưa liên kết",
    connect: { label: "Liên kết", href: "/api/connect/health" },
  });
  expect(row({ status: "sign-in-expired", lastSyncAt: NOW }).connect?.label).toBe("Liên kết lại");
  expect(row({ status: "failing", lastSyncAt: null }).title).toBe("Chưa có dữ liệu");
});

test("explains a failed connection in one sentence", () => {
  expect(connectError(null)).toBeNull();
  expect(connectError("not-granted")).toContain("chưa cho phép");
  expect(connectError("state")).toContain("quá hạn");
  expect(connectError("blocked")).toContain("Công ty");
  expect(connectError("blocked")).not.toContain("Thử lại");
  expect(connectError("constructor")).toBe(connectError("anything"));
});
