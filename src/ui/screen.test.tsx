// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { createSample } from "#shared/sample.ts";

const root = document.documentElement;

beforeEach(() => {
  window.scrollTo = () => {};
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  window.history.replaceState(null, "", "/cai-dat");
  vi.stubGlobal("fetch", async () => Response.json(createSample()));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function scrollPageTo(y: number) {
  vi.stubGlobal("scrollY", y);
  fireEvent.scroll(window);
  return root.hasAttribute("data-scrolled");
}

test("the header is told when something runs under it", async () => {
  render(<App />);
  // The screen can be drawn a moment before it listens for scrolling.
  await waitFor(() => expect(scrollPageTo(2)).toBe(true));
  expect(scrollPageTo(1)).toBe(false);
  expect(scrollPageTo(700)).toBe(true);
  expect(scrollPageTo(-40)).toBe(false);
});

test.each([
  ["/", "Hôm nay"],
  ["/giac-ngu", "Giấc ngủ"],
  ["/van-dong", "Vận động"],
  ["/xu-huong", "Xu hướng"],
  ["/cong-viec", "Công việc"],
  ["/cai-dat", "Cài đặt"],
  ["/chu-ky", "Chu kỳ"],
  ["/canh-bao", "Cảnh báo"],
])("%s is named in the page title", async (path, name) => {
  window.history.replaceState(null, "", path);
  render(<App />);
  await screen.findByRole("heading", { level: 1 });
  expect(document.title).toBe(`${name} · Shibit Air`);
});

test("the page title follows a link and Back", async () => {
  window.history.replaceState(null, "", "/");
  render(<App />);
  await screen.findByRole("heading", { level: 1 });
  fireEvent.click(screen.getByRole("link", { name: "Giấc ngủ" }));
  await screen.findByRole("heading", { level: 1, name: "Giấc ngủ" });
  expect(document.title).toBe("Giấc ngủ · Shibit Air");
  act(() => {
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(document.title).toBe("Hôm nay · Shibit Air");
});
