// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { AlertsScreen } from "#app/screens/alerts.tsx";
import type { Actions } from "#app/store.ts";
import { createSample } from "#shared/sample.ts";

function Harness() {
  const [snapshot, setSnapshot] = useState(createSample);
  const actions: Actions = {
    saveSettings: vi.fn(),
    logPeriod: vi.fn(),
    removePeriod: vi.fn(),
    saveFeelings: vi.fn(),
    switchCalendar: vi.fn(),
    disconnectCalendar: vi.fn(),
    dismissAlert: (date, rule) =>
      setSnapshot((now) => ({ ...now, dismissedAlerts: [...now.dismissedAlerts, { date, rule }] })),
    restoreAlerts: (date) =>
      setSnapshot((now) => ({
        ...now,
        dismissedAlerts: now.dismissedAlerts.filter((alert) => alert.date !== date),
      })),
  };
  return <AlertsScreen health={readHealth(snapshot, 0)} actions={actions} />;
}

afterEach(cleanup);

const focused = () => document.activeElement?.getAttribute("aria-label");
const button = (name: string | RegExp) => screen.getByRole("button", { name });

test("dismissing moves focus to the next alert, then to the way back", () => {
  render(<Harness />);
  fireEvent.click(button("Đã hiểu: Tim nghỉ cao, HRV thấp"));
  expect(focused()).toBe("Đã hiểu: Thiếu ngủ 7\u00a0giờ 24\u00a0phút");
  expect(screen.getByText("1 điều").closest("[aria-live=polite]")).not.toBeNull();

  fireEvent.click(button(/Thiếu ngủ/));
  expect(document.activeElement).toBe(button("Xem lại"));

  fireEvent.click(button("Xem lại"));
  expect(focused()).toBe("Đã hiểu: Tim nghỉ cao, HRV thấp");
});

test("the only switches are the two kinds sent to the phone", () => {
  render(<Harness />);
  expect(screen.getAllByRole("switch").map(({ textContent }) => textContent)).toEqual([
    expect.stringContaining("Giờ ngủ tối nay"),
    expect.stringContaining("Cơ thể khác thường"),
  ]);
});
