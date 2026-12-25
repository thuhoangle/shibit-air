// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { createSample } from "#shared/sample.ts";

const saved = vi.fn<(settings: unknown) => void>();

function showModal(this: HTMLDialogElement) {
  this.open = true;
}

function close(this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event("close"));
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = close;
  window.scrollTo = () => {};
  window.history.replaceState(null, "", "/?sua=1");
  vi.stubGlobal("fetch", async (_path: string, init?: RequestInit) => {
    if (init?.method === "PUT") saved(JSON.parse(String(init.body)));
    return Response.json(createSample());
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  saved.mockClear();
});

const rowLabels = () =>
  screen.getAllByRole("button", { name: /vị trí/ }).map((row) => row.getAttribute("aria-label"));

function hideApp() {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  vi.restoreAllMocks();
}

test("hides a block and offers it back", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Ẩn Khác mọi ngày" }));
  expect(rowLabels()).not.toContainEqual(expect.stringContaining("Khác mọi ngày"));
  expect(screen.queryByRole("region", { name: "Khác mọi ngày", hidden: true })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Hiện lại Khác mọi ngày" }));
  expect(rowLabels()).toContainEqual(expect.stringContaining("Khác mọi ngày"));
});

test("moves a block with the arrows and saves the order once", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: /^Công việc, vị trí 1/ }));
  fireEvent.click(screen.getByRole("button", { name: "Đưa Công việc xuống" }));
  fireEvent.click(screen.getByRole("button", { name: "Đưa Công việc xuống" }));
  expect(rowLabels()).toContain("Công việc, vị trí 3 trên 5");
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(saved.mock.calls[0]?.[0]).toMatchObject({
    blockOrder: ["diff", "vitals", "work", "move", "cycle"],
  });
});

test("sends a waiting change when the app is closed right after it", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Ẩn Vận động" }));
  expect(saved).not.toHaveBeenCalled();
  hideApp();
  expect(saved).toHaveBeenCalledOnce();
});

test("closing the sheet returns to the plain address", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Xong" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.location.search).toBe("");
});
