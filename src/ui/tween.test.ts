// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useTween } from "#app/ui/tween.ts";

const setReducedMotion = (matches: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches });
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  setReducedMotion(false);
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("a number moves to its new value and turns back from where it is", () => {
  const { result, rerender } = renderHook(useTween, { initialProps: 0 });
  expect(result.current).toBe(0);
  rerender(100);
  expect(result.current).toBe(0);
  wait(48);
  const reached = result.current;
  expect(reached).toBeGreaterThan(0);
  expect(reached).toBeLessThan(100);
  rerender(0);
  expect(result.current).toBe(reached);
  wait(300);
  expect(result.current).toBe(0);
});

test("Reduce Motion shows the new value at once", () => {
  setReducedMotion(true);
  const { result, rerender } = renderHook(useTween, { initialProps: 0 });
  rerender(100);
  expect(result.current).toBe(100);
});
