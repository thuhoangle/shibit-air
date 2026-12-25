// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { WorkScreen } from "#app/screens/work.tsx";
import { screenProps } from "#app/test/screen-props.ts";
import { createSample } from "#shared/sample.ts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sample = createSample();
const isPressed = (name: RegExp) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true";

test("falls back to the current slot when the chosen one is gone", () => {
  const view = render(<WorkScreen {...screenProps()} />);
  fireEvent.click(screen.getByRole("button", { name: /Họp 11:00–12:00/ }));
  expect(isPressed(/Họp 11:00–12:00/)).toBe(true);
  expect(screen.getByText("11:00–12:00, đã xong")).toBeTruthy();
  const later = sample.busyTimes.filter(
    ({ start }) => start !== Date.parse("2026-12-25T11:00+07:00"),
  );
  view.rerender(<WorkScreen {...screenProps({ busyTimes: later })} />);
  expect(isPressed(/^Trống 1\u00a0giờ 18\u00a0phút/)).toBe(true);
});

test("offers only the way to Cài đặt when no calendar is connected", () => {
  render(<WorkScreen {...screenProps({ calendars: [] })} />);
  const link = screen.getByRole("link", { name: "Chọn lịch trong Cài đặt" });
  expect(link.getAttribute("href")).toBe("/cai-dat");
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});

test("does not call a coming day free of meetings when it was not read", () => {
  const lastSyncAt = Date.parse("2026-12-16T10:00+07:00");
  const calendars = sample.calendars.map((source) => ({
    ...source,
    connection: { status: "sign-in-expired" as const, lastSyncAt },
  }));
  render(<WorkScreen {...screenProps({ calendars })} />);
  expect(screen.getByRole("button", { name: "Thứ Hai, họp 2\u00a0giờ" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Thứ Sáu, chưa rõ giờ họp" })).toBeTruthy();
});

const named = (title: string | null) =>
  sample.busyTimes.map((time) =>
    time.start === Date.parse("2026-12-25T15:30+07:00") ? { ...time, title } : time,
  );
const pick = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const cutOffNames = () =>
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(69);

test("shows the name and the kind of the chosen slot, and only the kind without a name", () => {
  const view = render(<WorkScreen {...screenProps()} />);
  pick(/^Việc cá nhân 17:30/);
  expect(screen.getByText("Khám răng").closest("[aria-hidden]")?.textContent).toBe(
    "Khám răngCá nhân",
  );
  expect(screen.queryByRole("button", { name: "Khám răng" })).toBeNull();
  view.rerender(<WorkScreen {...screenProps({ busyTimes: named(null) })} />);
  pick(/^Họp 15:30/);
  expect(document.querySelector(".slot-words [aria-hidden=false]")?.textContent).toBe("Công việc");
});

test("opens a name that is cut off, and closes it when another slot is chosen", () => {
  cutOffNames();
  render(<WorkScreen {...screenProps({ busyTimes: named("Tên dài") })} />);
  pick(/^Họp 15:30/);
  pick(/^Tên dài$/);
  expect(screen.getByRole("button", { name: "Tên dài", expanded: true })).toBeTruthy();
  pick(/^Tên dài$/);
  expect(screen.getByRole("button", { name: "Tên dài", expanded: false })).toBeTruthy();
  pick(/^Tên dài$/);
  pick(/^Trống/);
  pick(/^Họp 15:30/);
  expect(screen.queryByRole("button", { expanded: true })).toBeNull();
});

test("looks again whether a name fits when the calendar renames the event", () => {
  const view = render(<WorkScreen {...screenProps({ busyTimes: named("Tên ngắn") })} />);
  pick(/^Họp 15:30/);
  cutOffNames();
  view.rerender(<WorkScreen {...screenProps({ busyTimes: named("Tên dài") })} />);
  expect(screen.getByRole("button", { name: "Tên dài", expanded: false })).toBeTruthy();
});

test("keeps the chosen slot in view when the screen gets narrower", () => {
  render(<WorkScreen {...screenProps()} />);
  pick(/^Việc cá nhân 17:30/);
  const row = document.querySelector<HTMLElement>(".slot-row");
  if (!row) throw new Error("no slot row");
  vi.spyOn(row, "clientWidth", "get").mockReturnValue(320);
  vi.spyOn(row, "scrollWidth", "get").mockReturnValue(500);
  vi.spyOn(row, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 320, 64));
  const slot = screen.getByRole("button", { name: /^Việc cá nhân 17:30/ });
  vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(new DOMRect(400, 8, 60, 48));
  fireEvent(window, new Event("resize"));
  expect(row.scrollLeft).toBe(180);
});

const hint = () => screen.getByText(/^Đêm qua ngủ ít, nên/).getAttribute("aria-hidden");

test("keeps the sleep hint with the free slot", () => {
  render(<WorkScreen {...screenProps()} />);
  expect(hint()).toBe("false");
  pick(/^Họp 11:00/);
  expect(hint()).toBe("true");
});

test("describes only the kinds of time that the arc shows", () => {
  const calendars = sample.calendars.filter(({ label }) => label === "personal");
  render(<WorkScreen {...screenProps({ calendars })} />);
  const label = screen.getByRole("img", { name: /^Ngày làm việc/ }).getAttribute("aria-label");
  expect(label).toMatch(/, đoạn tím là việc cá nhân, đoạn trắng là trống$/);
  expect(label).not.toContain("họp");
});

test("explains the colours only when a personal event is drawn", () => {
  const view = render(<WorkScreen {...screenProps()} />);
  expect(document.querySelector(".arc-legend")?.textContent).toBe("Công việcCá nhân");
  const calendars = sample.calendars.filter(({ label }) => label === "work");
  view.rerender(<WorkScreen {...screenProps({ calendars })} />);
  expect(document.querySelector(".arc-legend")).toBeNull();
});
