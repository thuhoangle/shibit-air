// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { CurveView } from "#app/derive/cycle-view.ts";
import { CycleCurve } from "#app/screens/cycle/curve.tsx";

beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: false })));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const curveOf = (days: number, day: number): CurveView => ({
  heights: Array.from({ length: days }, () => 60),
  day,
  ovulationDay: 14,
  ovulationDate: "20/12",
  nextDate: "3/1",
  phases: [],
  labels: [],
});

test("the dot stays on the line when a shorter cycle follows a late day", () => {
  const { container, rerender } = render(<CycleCurve curve={curveOf(33, 33)} phase="before" />);
  rerender(<CycleCurve curve={curveOf(28, 10)} phase="after" />);
  const dot = container.querySelector(".cycle-dot");
  expect(Number(dot?.getAttribute("cx"))).toBeLessThan(390);
  expect(dot?.getAttribute("cy")).toBe("60");
});

test.each([
  [28, 1],
  [28, 28],
  [45, 45],
])("in a cycle of %i days the dot of day %i is whole", (days, day) => {
  const { container } = render(<CycleCurve curve={curveOf(days, day)} phase="before" />);
  const x = Number(container.querySelector(".cycle-dot")?.getAttribute("cx"));
  expect(x).toBeGreaterThanOrEqual(12.5);
  expect(x).toBeLessThanOrEqual(390 - 12.5);
});

test("the dot of the last day keeps the height of that day", () => {
  const curve = { ...curveOf(45, 45), heights: [...Array.from({ length: 44 }, () => 90), 40] };
  const { container } = render(<CycleCurve curve={curve} phase="before" />);
  expect(Number(container.querySelector(".cycle-dot")?.getAttribute("cy"))).toBeCloseTo(40);
});
