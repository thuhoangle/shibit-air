// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { SleepScreen } from "#app/screens/sleep.tsx";
import type { Actions } from "#app/store.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const actions = {} as Actions;

function show(change: Partial<Snapshot> = {}) {
  const health = readHealth({ ...sample, ...change }, 0);
  render(<SleepScreen health={health} actions={actions} />);
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const chart = () => screen.queryByRole("img", { name: /giai đoạn ngủ từ/ });

const caption = () =>
  document.querySelector(".night-chart-head .faces > [aria-hidden='false']")?.textContent;

beforeEach(() => {
  window.scrollBy = () => {};
});
afterEach(cleanup);

test("opens on the cycles and switches to the whole night and back", () => {
  show();
  expect(screen.getAllByRole("button", { name: /^Chặng/ })).toHaveLength(4);
  expect(chart()).toBeNull();
  fireEvent.click(button("Xem cả đêm"));
  expect(chart()).not.toBeNull();
  expect(screen.queryByRole("button", { name: /^Chặng/ })).toBeNull();
  fireEvent.click(button("Từng chặng"));
  expect(chart()).toBeNull();
});

test("a stage opens the whole night, and a second tap closes it", () => {
  show();
  fireEvent.click(button(/^Ngủ sâu, 58\u00a0phút/));
  expect(button(/^Ngủ sâu, 58\u00a0phút/).getAttribute("aria-pressed")).toBe("true");
  expect(caption()).toMatch(/^Ngủ sâu 3\slần lâu\snhất\s26\sphút$/);
  fireEvent.click(button(/^Ngủ sâu, 58\u00a0phút/));
  expect(chart()).toBeNull();
});

test("a cycle tells when it ended and lets go on a second tap", () => {
  show();
  fireEvent.click(button(/^Chặng 3/));
  expect(caption()).toContain("Chặng 3, đến 4:55");
  fireEvent.click(button(/^Chặng 3/));
  expect(caption()).not.toContain("Chặng 3");
});

test("splits the night into its longest part and joins it again", () => {
  show();
  fireEvent.click(button("Tách ra"));
  expect(screen.getByText("Đang tính riêng hai đoạn")).toBeDefined();
  expect(button("Ngủ sâu, 12\u00a0phút, cả đêm 58\u00a0phút")).toBeDefined();
  fireEvent.click(button("Nối lại"));
  expect(button(/^Ngủ sâu, 58\u00a0phút/)).toBeDefined();
});

test("walks through the nights with the arrow keys", () => {
  show();
  const nights = screen.getByRole("group", { name: "14 đêm gần đây" });
  const last = within(nights).getByRole("button", { name: /^Đêm qua/ });
  fireEvent.keyDown(last, { key: "ArrowLeft" });
  expect(document.activeElement?.getAttribute("aria-label")).toBe(
    "Sáng 24/12, ngủ 6\u00a0giờ 45\u00a0phút",
  );
  expect(screen.getByRole("heading", { name: "Sáng 24/12, ngủ sớm 6\u00a0phút" })).toBeDefined();
  fireEvent.keyDown(document.activeElement ?? nights, { key: "Home" });
  expect(screen.getByRole("heading", { name: /^Sáng 12\/12/ })).toBeDefined();
});

test("shows one sentence and hides what it cannot fill without last night", () => {
  show({ sleep: sample.sleep.slice(0, -2) });
  expect(screen.getByText("Vòng có đo đêm qua, nhưng Google chưa có giấc ngủ.")).toBeDefined();
  expect(screen.getByRole("heading", { name: "Chờ giấc ngủ từ Google" })).toBeDefined();
  expect(screen.getByText("Sáng thứ Năm 24/12")).toBeDefined();
  expect(screen.queryByRole("heading", { name: /^Tim/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Tách ra" })).toBeNull();
  expect(screen.getByRole("heading", { name: /^Tối nay ngủ trước/ })).toBeDefined();
});

test("links to the cycle only before the period", () => {
  show();
  expect(screen.getByRole("link", { name: "Đang trước kỳ" }).getAttribute("href")).toBe("/chu-ky");
  cleanup();
  show({ periodStarts: [...sample.periodStarts, "2026-12-24"] });
  expect(screen.queryByRole("link", { name: "Đang trước kỳ" })).toBeNull();
});
