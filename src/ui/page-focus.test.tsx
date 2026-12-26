// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { createSample } from "#shared/sample.ts";

const heading = () => screen.getByRole("heading", { level: 1 });
const link = (name: string | RegExp) => screen.getByRole("link", { name });

async function follow(name: string | RegExp, title: string | RegExp) {
  fireEvent.click(link(name));
  await screen.findByRole("heading", { level: 1, name: title });
}

async function openApp(path: string) {
  window.history.replaceState(null, "", path);
  render(<App />);
  await screen.findByRole("heading", { level: 1 });
}

beforeEach(() => {
  window.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal = () => {};
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("fetch", async () => Response.json(createSample()));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a link that goes away with its screen hands focus to the new heading", async () => {
  await openApp("/");
  const focus = vi.spyOn(HTMLElement.prototype, "focus");
  link(/^Cảnh báo/).focus();
  await follow(/^Cảnh báo/, "Cảnh báo");
  expect(document.activeElement).toBe(heading());
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
});

test("so does a tapped link that Safari never focused", async () => {
  await openApp("/canh-bao");
  await follow("Về Hôm nay", /^Chào/);
  expect(document.activeElement).toBe(heading());
});

test("a tab keeps focus", async () => {
  await openApp("/");
  const tab = link("Giấc ngủ");
  tab.focus();
  await follow("Giấc ngủ", "Giấc ngủ");
  expect(document.activeElement).toBe(tab);
});

test("a tab that Safari never focused does not send focus elsewhere", async () => {
  await openApp("/");
  await follow("Giấc ngủ", "Giấc ngủ");
  expect(document.activeElement).toBe(document.body);
});

test("opening the app and going Back leave focus alone", async () => {
  await openApp("/");
  expect(document.activeElement).toBe(document.body);
  await follow(/^Cảnh báo/, "Cảnh báo");
  act(() => {
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(document.activeElement).toBe(document.body);
});

test("a new query on the same screen leaves focus alone", async () => {
  await openApp("/");
  const button = screen.getByRole("button", { name: /Sửa/ });
  button.focus();
  fireEvent.click(button);
  expect(window.location.search).toBe("?sua=1");
  expect(document.activeElement).toBe(button);
});
