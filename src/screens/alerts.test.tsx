// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { AlertsScreen } from "#app/screens/alerts.tsx";
import type { Actions } from "#app/store.ts";
import { createSample } from "#shared/sample.ts";
import type { Settings } from "#shared/settings.ts";

const saveSettings = vi.fn<(change: Partial<Settings>) => void>();

function Harness() {
  const [snapshot, setSnapshot] = useState(createSample);
  const actions: Actions = {
    saveSettings,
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

afterEach(() => {
  cleanup();
  saveSettings.mockClear();
});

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

test("a switch saves every rule, with its own one flipped", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("switch", { name: /HRV thấp nhiều đêm/ }));
  expect(saveSettings).toHaveBeenCalledWith({
    alerts: { "several-measures": true, "sleep-owed": true, "low-hrv": true, bedtime: true },
  });
});
