// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { usePageFade } from "#app/ui/page-fade.ts";
import { navigate, usePath } from "#app/ui/router.ts";

const opacity = () => document.querySelector("h1")?.style.opacity;
const setReducedMotion = (matches: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches });
};

function Page() {
  const path = usePath();
  usePageFade(path);
  return (
    <main className="screen">
      <div className="sky" />
      <section className="hero">
        <h1>{path}</h1>
      </section>
    </main>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  window.scrollTo = vi.fn();
  setReducedMotion(false);
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("a tapped screen fades in and leaves nothing behind", () => {
  render(<Page />);
  expect(opacity()).toBe("");
  act(() => navigate("/xu-huong"));
  expect(opacity()).toBe("0.3");
  expect(document.querySelector<HTMLElement>(".hero")?.style.opacity).toBe("");
  vi.advanceTimersByTime(50);
  expect(Number(opacity())).toBeGreaterThan(0.3);
  vi.advanceTimersByTime(250);
  expect(opacity()).toBe("");
});

test("Back shows the screen at once, even during a fade", () => {
  render(<Page />);
  act(() => navigate("/xu-huong"));
  act(() => {
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(document.querySelector("h1")?.textContent).toBe("/");
  expect(opacity()).toBe("");
  vi.advanceTimersByTime(50);
  expect(opacity()).toBe("");
});

test("the same screen with another query does not fade", () => {
  render(<Page />);
  act(() => navigate("/", "?sua=1"));
  expect(opacity()).toBe("");
});

test("Reduce Motion opens a screen at once", () => {
  setReducedMotion(true);
  render(<Page />);
  act(() => navigate("/giac-ngu"));
  expect(opacity()).toBe("");
});
