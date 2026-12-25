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
  HTMLDialogElement.prototype.getAnimations = () => [];
  HTMLElement.prototype.setPointerCapture = () => {};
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

const at = (clientY: number, pointerId = 1) => ({ button: 0, pointerId, clientY });

async function holdFirstRow() {
  render(<App />);
  const row = (await screen.findByRole("button", { name: /vị trí 1/ })).closest("li");
  const handle = row?.querySelector(".handle");
  if (!row || !handle) throw new Error("No row to hold");
  fireEvent.pointerDown(handle, at(100));
  return { row, handle };
}

test("a dragged row follows the finger, swaps on the way and saves once", async () => {
  const { row, handle } = await holdFirstRow();
  for (const y of [130, 160, 190]) fireEvent.pointerMove(handle, at(y));
  expect(row.style.translate).toBe("0px 90px");
  expect(rowLabels()).toContain("Công việc, vị trí 2 trên 5");
  fireEvent.pointerUp(handle, at(200));
  expect(row.style.translate).toBe("0px 74px");
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(saved.mock.calls[0]?.[0]).toMatchObject({
    blockOrder: ["diff", "work", "vitals", "move", "cycle"],
  });
});

test("a row dropped where it was, or cancelled, goes back without a save", async () => {
  const { row, handle } = await holdFirstRow();
  fireEvent.pointerMove(handle, at(120));
  fireEvent.pointerUp(handle, at(120));
  expect(row.style.translate).toBe("0px");
  fireEvent.pointerDown(handle, at(100));
  fireEvent.pointerMove(handle, at(300));
  fireEvent.pointerUp(handle, at(300, 2));
  fireEvent.pointerCancel(handle, at(300));
  expect(row.style.translate).toBe("0px");
  hideApp();
  expect(saved).not.toHaveBeenCalled();
});

test("a held row that gets hidden ends the drag and leaves the order alone", async () => {
  const { row, handle } = await holdFirstRow();
  fireEvent.pointerMove(handle, at(190));
  fireEvent.click(screen.getByRole("button", { name: "Ẩn Công việc" }));
  expect(row.isConnected).toBe(false);
  const next = screen.getByRole("button", { name: /^Khác mọi ngày, vị trí 1/ }).closest("li");
  const nextHandle = next?.querySelector(".handle");
  if (!next || !nextHandle) throw new Error("No row to hold");
  fireEvent.pointerMove(nextHandle, at(300));
  fireEvent.pointerUp(nextHandle, at(300));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(saved.mock.calls[0]?.[0]).toMatchObject({
    blockOrder: ["work", "diff", "vitals", "move", "cycle"],
    hiddenBlocks: ["work"],
  });

  fireEvent.pointerDown(nextHandle, at(100, 2));
  fireEvent.pointerMove(nextHandle, at(130, 2));
  expect(next.style.translate).toBe("0px 30px");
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
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(window.location.search).toBe("");
});

test("the sheet stays until its way out has played", async () => {
  const { promise, resolve } = Promise.withResolvers<Animation>();
  HTMLDialogElement.prototype.getAnimations = () => [{ finished: promise } as Animation];
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Xong" }));
  await act(async () => {});
  expect(screen.getByRole("dialog").className).toContain("leaving");
  resolve({} as Animation);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
