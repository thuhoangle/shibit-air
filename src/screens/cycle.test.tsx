// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { CycleScreen } from "#app/screens/cycle.tsx";
import type { Actions } from "#app/store.ts";
import { idleActions, screenProps } from "#app/test/screen-props.ts";
import { createSample } from "#shared/sample.ts";
import type { LocalDate } from "tinh-toan";

const animate = vi.fn();
beforeEach(() => {
  animate.mockClear();
  Element.prototype.animate = animate;
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
});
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

const phaseOf = (day: Element) => day.className.match(/phase-\w+/)?.[0];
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

test("the cards ease in for another phase, not on opening or within one phase", () => {
  render(<CycleScreen {...screenProps()} />);
  expect(animate).not.toHaveBeenCalled();
  const days = [...document.querySelectorAll(".cycle-day")];
  const shown = days.find((day) => day.getAttribute("aria-pressed") === "true");
  if (!shown) throw new Error("no day shown");
  const same = days.find((day) => day !== shown && phaseOf(day) === phaseOf(shown));
  const other = days.find((day) => phaseOf(day) !== phaseOf(shown));
  if (!same || !other) throw new Error("the sample week has one phase");
  fireEvent.click(same);
  expect(animate).not.toHaveBeenCalled();
  fireEvent.click(other);
  expect(animate).toHaveBeenCalled();
});

test("the connection notice leads to Settings", () => {
  render(<CycleScreen {...screenProps({ healthConnection: { status: "never-connected" } })} />);
  const link = screen.getByRole("link", {
    name: "Chưa liên kết Google Health. Mở Cài đặt để liên kết.",
  });
  expect(link.getAttribute("href")).toBe("/cai-dat");
});

test("a late period asks for the day it started and drops every estimate", () => {
  const logPeriod = vi.fn<Actions["logPeriod"]>();
  const props = screenProps({ periodStarts: ["2026-10-29", "2026-11-25"] });
  render(<CycleScreen {...props} actions={{ ...props.actions, logPeriod }} />);
  expect(screen.getByRole("heading", { name: "App đang tạm ngừng dự đoán" })).toBeTruthy();
  expect(screen.queryByText(/hợp với/)).toBeNull();
  expect(screen.queryByText(/Rụng trứng/)).toBeNull();
  press("Ngày 23/12");
  press("Kỳ bắt đầu 23/12");
  expect(logPeriod).toHaveBeenCalledWith("2026-12-23");
});

test("uneven cycles show a range and no phases", () => {
  const periodStarts = ["2026-08-29", "2026-09-22", "2026-11-02", "2026-12-07"];
  render(<CycleScreen {...screenProps({ periodStarts })} />);
  expect(screen.getByRole("img", { name: /từ 31\/12 đến 17\/1/ })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Gợi ý theo giai đoạn đang tắt" })).toBeTruthy();
  expect(screen.queryByText("Trước kỳ")).toBeNull();
  expect(button("Kỳ bắt đầu hôm nay")).toBeTruthy();
});

function sideOfDueDate(periodStarts: readonly LocalDate[]) {
  render(<CycleScreen {...screenProps({ periodStarts })} />);
  const side = screen.getByText(/^Dự đoán/).getAttribute("text-anchor");
  cleanup();
  return side;
}

test("the due date of a very late period is written away from the left edge", () => {
  expect(sideOfDueDate(["2026-08-15", "2026-09-05", "2026-09-26"])).toBe("start");
  expect(sideOfDueDate(["2026-10-26", "2026-11-23"])).toBe("end");
});
