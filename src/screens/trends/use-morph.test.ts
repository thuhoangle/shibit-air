// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { TrendChart } from "#app/derive/trends.ts";
import { useMorph } from "#app/screens/trends/use-morph.ts";

const chartAt = (y: number): TrendChart => ({
  nights: [{ date: "2026-12-24", x: 10, y, outside: false, label: "", spoken: "" }],
  band: { y, height: 20, text: "" },
  headline: "",
  waiting: [],
});
const setReducedMotion = (matches: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches });
};

beforeEach(() => {
  setReducedMotion(false);
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const start = () => {
  const view = renderHook(({ chart, metric }) => useMorph(chart, metric), {
    initialProps: { chart: chartAt(0), metric: "hrv" },
  });
  const height = () => view.result.current.dots[0]?.y ?? Number.NaN;
  return { ...view, height };
};

test("another metric starts from the drawing on screen and lands on its own", () => {
  const { rerender, height, result } = start();
  rerender({ chart: chartAt(100), metric: "resting" });
  expect(height()).toBe(0);
  wait(32);
  expect(height()).toBeGreaterThan(0);
  expect(height()).toBeLessThan(100);
  expect(result.current.band?.y).toBe(height());
  wait(300);
  expect(height()).toBe(100);
});

test("a change during the move goes on from where the drawing is", () => {
  const { rerender, height } = start();
  rerender({ chart: chartAt(100), metric: "resting" });
  wait(48);
  const reached = height();
  rerender({ chart: chartAt(0), metric: "hrv" });
  expect(height()).toBe(reached);
  wait(300);
  expect(height()).toBe(0);
});

test("new values of the same metric show at once", () => {
  const { rerender, height } = start();
  rerender({ chart: chartAt(40), metric: "hrv" });
  expect(height()).toBe(40);
});

test("Reduce Motion shows the other metric at once", () => {
  setReducedMotion(true);
  const { rerender, height } = start();
  rerender({ chart: chartAt(100), metric: "resting" });
  expect(height()).toBe(100);
});
