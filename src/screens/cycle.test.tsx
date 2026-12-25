// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { CycleScreen } from "#app/screens/cycle.tsx";
import type { Actions } from "#app/store.ts";
import { idleActions, screenProps } from "#app/test/screen-props.ts";
import { createSample } from "#shared/sample.ts";
import type { LocalDate } from "tinh-toan";

afterEach(cleanup);

function LoggingScreen() {
  const [periodStarts, setStarts] = useState<readonly LocalDate[]>([]);
  const actions: Actions = {
    ...idleActions(),
    logPeriod: (date) => setStarts([...periodStarts, date]),
    removePeriod: (date) => setStarts(periodStarts.filter((day) => day !== date)),
  };
  return (
    <CycleScreen health={readHealth({ ...createSample(), periodStarts }, 0)} actions={actions} />
  );
}

const button = (name: string) => screen.getByRole("button", { name });
function press(name: string) {
  button(name).focus();
  fireEvent.click(button(name));
}

test("the period button keeps the focus after logging and removing the first period", () => {
  render(<LoggingScreen />);
  press("Kỳ bắt đầu hôm nay");
  expect(document.activeElement).toBe(button("Đã ghi kỳ mới. Bỏ ghi"));
  press("Đã ghi kỳ mới. Bỏ ghi");
  expect(document.activeElement).toBe(button("Kỳ bắt đầu hôm nay"));
});

test("says why a cycle has no curve when its two starts are close", () => {
  const periodStarts = ["2026-10-19", "2026-11-16", "2026-12-14", "2026-12-25"];
  render(<CycleScreen {...screenProps({ periodStarts })} />);
  fireEvent.click(button("Tuần trước"));
  fireEvent.click(button("16/12, Kỳ kinh"));
  expect(screen.getByText(/^Hai kỳ này cách nhau 11 ngày/)).toBeTruthy();
  expect(screen.queryByText(/Cần một chu kỳ trọn vẹn/)).toBeNull();
});

test("the connection notice leads to Settings", () => {
  render(<CycleScreen {...screenProps({ healthConnection: { status: "never-connected" } })} />);
  const link = screen.getByRole("link", { name: "Chưa nối Google Health. Mở Cài đặt để nối." });
  expect(link.getAttribute("href")).toBe("/cai-dat");
});
