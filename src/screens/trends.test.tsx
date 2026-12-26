// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { TrendsScreen } from "#app/screens/trends.tsx";
import type { Actions } from "#app/store.ts";
import { screenProps } from "#app/test/screen-props.ts";
import { createSample } from "#shared/sample.ts";

const actions: Actions = {
  saveSettings: vi.fn(),
  logPeriod: vi.fn(),
  removePeriod: vi.fn(),
  saveFeelings: vi.fn(),
  switchCalendar: vi.fn(),
  disconnectCalendar: vi.fn(),
  dismissAlert: vi.fn(),
  restoreAlerts: vi.fn(),
};

beforeEach(() => {
  window.history.replaceState(null, "", "/xu-huong?chi-so=tim-nghi");
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  HTMLElement.prototype.setPointerCapture = () => {};
  HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 342, 150);
  render(<TrendsScreen health={readHealth(createSample(), 0)} actions={actions} />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const slider = () => screen.getByRole("slider", { name: "Chọn đêm" });
const spoken = () => slider().getAttribute("aria-valuetext");

test("the query opens a metric and a tab replaces it without a history step", () => {
  const steps = window.history.length;
  expect(screen.getByRole("button", { name: "Tim nghỉ" }).ariaPressed).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Giờ ngủ" }));
  expect(window.location.search).toBe("?chi-so=gio-ngu");
  expect(document.querySelector("[aria-live] > [aria-hidden='false']")?.textContent).toContain(
    "Thường ngủ 6\u00a0giờ 42\u00a0phút",
  );
  expect(window.history.length).toBe(steps);
});

test("arrow keys start at last night and Escape clears", () => {
  fireEvent.keyDown(slider(), { key: "ArrowLeft" });
  expect(spoken()).toBe("Thứ Sáu 25/12, 61 bpm, tập muộn, trên mức quen");
  fireEvent.change(slider(), { target: { value: "0" } });
  expect(spoken()).toBe("Thứ Bảy 12/12, 58 bpm, trong mức quen");
  fireEvent.keyDown(slider(), { key: "Escape" });
  expect(spoken()).toBe("4 trên 14 đêm nằm ngoài mức quen");
});

test("the drawn band is named as the current one", () => {
  expect(document.querySelector("[aria-hidden='false'] > .trend-legend")?.textContent).toBe(
    "Hiện quen 55–60 bpmLệch",
  );
});

test("a tap picks the nearest night, a drag follows, a second tap clears", () => {
  const chart = slider().parentElement ?? document.body;
  const press = { isPrimary: true, button: 0, pointerId: 1 };
  fireEvent.pointerDown(chart, { ...press, clientX: 60 });
  fireEvent.pointerUp(chart, press);
  expect(spoken()).toContain("14/12");

  fireEvent.pointerDown(chart, { ...press, clientX: 60 });
  fireEvent.pointerMove(chart, { ...press, clientX: 158 });
  fireEvent.pointerUp(chart, press);
  expect(spoken()).toContain("18/12");

  fireEvent.pointerDown(chart, { ...press, clientX: 158 });
  fireEvent.pointerUp(chart, press);
  expect(spoken()).toBe("4 trên 14 đêm nằm ngoài mức quen");
});

test("scrolling the page from the chart keeps the earlier choice", () => {
  const chart = slider().parentElement ?? document.body;
  fireEvent.pointerDown(chart, { isPrimary: true, button: 0, clientX: 60 });
  fireEvent.pointerCancel(chart);
  expect(spoken()).toBe("4 trên 14 đêm nằm ngoài mức quen");
});

test("a finger that starts a scroll on the chart does not flash a night", () => {
  vi.useFakeTimers();
  const chart = slider().parentElement ?? document.body;
  const press = { isPrimary: true, button: 0, pointerId: 1, clientX: 60 };
  const nothing = spoken();
  fireEvent.pointerDown(chart, press);
  act(() => vi.advanceTimersByTime(60));
  expect(spoken()).toBe(nothing);
  fireEvent.pointerCancel(chart, press);
  act(() => vi.advanceTimersByTime(200));
  expect(spoken()).toBe(nothing);

  fireEvent.pointerDown(chart, press);
  act(() => vi.advanceTimersByTime(120));
  expect(spoken()).toContain("14/12");
});

test("a slow scroll on the chart picks nothing until the finger rests", () => {
  vi.useFakeTimers();
  const chart = slider().parentElement ?? document.body;
  const press = { isPrimary: true, button: 0, pointerId: 1, clientX: 60 };
  const nothing = spoken();
  fireEvent.pointerDown(chart, { ...press, clientY: 0 });
  for (const clientY of [2, 5, 9]) {
    act(() => vi.advanceTimersByTime(80));
    fireEvent.pointerMove(chart, { ...press, clientY });
    expect(spoken()).toBe(nothing);
  }
  act(() => vi.advanceTimersByTime(120));
  expect(spoken()).toContain("14/12");
});

test("the progress to a usual range is shown only until there is one", () => {
  const title = "Đang học mức quen của bạn";
  const { rerender } = render(<TrendsScreen {...screenProps()} />);
  expect(screen.queryByText(title)).toBeNull();
  const { daily } = createSample();
  const hrv = daily.hrv.slice(-1);
  rerender(<TrendsScreen {...screenProps({ daily: { ...daily, hrv } })} />);
  expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getAllByText("Đã có 1 trên 14 đêm")).toHaveLength(1);
});

test("pale dots stand for the nights without a value until there is a band", () => {
  cleanup();
  const { daily } = createSample();
  const open = (hrv: typeof daily.hrv) => {
    window.history.replaceState(null, "", "/xu-huong?chi-so=hrv");
    return render(<TrendsScreen {...screenProps({ daily: { ...daily, hrv } })} />).container;
  };
  const early = open(daily.hrv.slice(-1));
  expect(early.querySelectorAll(".waiting-night")).toHaveLength(13);
  expect(early.textContent).toContain("Đêm nào có số, chấm đó có màu.");
  cleanup();
  const known = open(daily.hrv);
  expect(known.querySelectorAll(".waiting-night")).toHaveLength(0);
  expect(known.textContent).not.toContain("Đêm nào có số");
});

test("a metric with older nights only has no recent number", () => {
  cleanup();
  const { daily } = createSample();
  const hrv = daily.hrv.slice(-10).map(({ value }, index) => {
    const day = new Date(Date.UTC(2026, 11, 1 + index)).toISOString().slice(0, 10);
    return { date: day, value };
  });
  render(<TrendsScreen {...screenProps({ daily: { ...daily, hrv } })} />);
  expect(screen.getByText("Chưa có số gần đây")).toBeTruthy();
});

test("the card says so once every metric has its nights", () => {
  cleanup();
  const { daily } = createSample();
  render(<TrendsScreen {...screenProps({ daily: { ...daily, hrv: daily.hrv.slice(-14) } })} />);
  expect(screen.getByText(/^Đã đủ đêm\. Từ đêm sau/)).toBeTruthy();
});
