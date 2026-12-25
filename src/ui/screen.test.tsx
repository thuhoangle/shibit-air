// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { createSample } from "#shared/sample.ts";

const root = document.documentElement;

beforeEach(() => {
  window.scrollTo = () => {};
  window.history.replaceState(null, "", "/cai-dat");
  vi.stubGlobal("fetch", async () => Response.json(createSample()));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function scrollPageTo(y: number, pageHeight: number) {
  vi.spyOn(root, "scrollHeight", "get").mockReturnValue(pageHeight);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("scrollY", y);
  fireEvent.scroll(window);
  return root.hasAttribute("data-near-end");
}

test("marks which end of the page is nearer, however little it scrolls", async () => {
  render(<App />);
  await screen.findByRole("heading", { name: "Cài đặt" });
  expect(scrollPageTo(0, 1500)).toBe(false);
  expect(scrollPageTo(700, 1500)).toBe(true);
  expect(scrollPageTo(-40, 1500)).toBe(false);
  expect(scrollPageTo(40, 840)).toBe(true);
  expect(scrollPageTo(0, 800)).toBe(false);
});
