// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { WorkScreen } from "#app/screens/work.tsx";
import { screenProps } from "#app/test/screen-props.ts";
import { createSample } from "#shared/sample.ts";

afterEach(cleanup);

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
