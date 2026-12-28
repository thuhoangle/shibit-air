// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { scrollPageBy } from "#app/ui/page-scroll.ts";
import { createSample } from "#shared/sample.ts";

const installed = document.createElement("style");
installed.textContent = ".scroller { overflow-y: auto; }";

const box = () => {
  const found = document.querySelector(".scroller");
  if (!found) throw new Error("The screen has no .scroller");
  return found;
};
const title = (name: string) => screen.findByRole("heading", { level: 1, name });

function isScrolledAt(top: number) {
  box().scrollTop = top;
  fireEvent.scroll(box());
  return document.documentElement.hasAttribute("data-scrolled");
}

async function openTab(name: string) {
  fireEvent.click(screen.getByRole("link", { name }));
  await title(name);
}

async function goTo(step: 1 | -1, name: string) {
  const arrived = new Promise((resolve) => {
    window.addEventListener("popstate", resolve, { once: true });
  });
  await act(async () => {
    window.history.go(step);
    await arrived;
  });
  await title(name);
}

beforeEach(async () => {
  document.head.append(installed);
  window.scrollTo = vi.fn();
  window.scrollBy = vi.fn();
  Element.prototype.scrollTo = function (this: Element, ...args: unknown[]) {
    this.scrollTop = Number(args[1]);
  };
  // As in Safari 26.5.
  Element.prototype.scrollBy = function (this: Element, ...args: unknown[]) {
    this.scrollTop += 2 * Number(args[1]);
  };
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("fetch", async () => Response.json(createSample()));
  window.history.replaceState(null, "", "/cai-dat");
  render(<App />);
  await title("Cài đặt");
});

afterEach(() => {
  cleanup();
  installed.remove();
  vi.unstubAllGlobals();
});

test("the tab bar is outside the box that scrolls, which stays when the screen changes", async () => {
  const before = box();
  expect(before.contains(screen.getByRole("main"))).toBe(true);
  expect(before.contains(screen.getByRole("navigation"))).toBe(false);
  await openTab("Giấc ngủ");
  expect(box()).toBe(before);
});

test("the header is told when something in the box runs under it", async () => {
  await waitFor(() => expect(isScrolledAt(200)).toBe(true));
  expect(isScrolledAt(1)).toBe(false);
});

test("a tap on the current tab scrolls the box to the top", async () => {
  box().scrollTop = 300;
  await openTab("Cài đặt");
  expect(box().scrollTop).toBe(0);
});

test("Back and Forward return to where each screen was", async () => {
  box().scrollTop = 300;
  await openTab("Giấc ngủ");
  expect(box().scrollTop).toBe(0);
  box().scrollTop = 120;
  await goTo(-1, "Cài đặt");
  expect(box().scrollTop).toBe(300);
  await goTo(1, "Giấc ngủ");
  expect(box().scrollTop).toBe(120);
});

test("Back to the same screen returns to where it was, and the next screen opens at the top", async () => {
  box().scrollTop = 300;
  await openTab("Cài đặt");
  await goTo(-1, "Cài đặt");
  expect(box().scrollTop).toBe(300);
  await openTab("Giấc ngủ");
  expect(box().scrollTop).toBe(0);
});

test("keeping a control in place scrolls the box, not the document", () => {
  box().scrollTop = 300;
  scrollPageBy(-40);
  expect(box().scrollTop).toBe(260);
  expect(window.scrollBy).not.toHaveBeenCalled();
});

test("in a browser the document scrolls and the browser restores it", async () => {
  installed.remove();
  box().scrollTop = 300;
  await openTab("Cài đặt");
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  await openTab("Giấc ngủ");
  vi.mocked(window.scrollTo).mockClear();
  await goTo(-1, "Cài đặt");
  expect(window.scrollTo).not.toHaveBeenCalled();
});
