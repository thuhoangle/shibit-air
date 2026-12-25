// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { arcShare, sleepView } from "#app/derive/settings.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { SettingsScreen } from "#app/screens/settings.tsx";
import { arcPoint } from "#app/ui/curve.ts";
import { createSample } from "#shared/sample.ts";
import type { Settings } from "#shared/settings.ts";

const saveSettings = vi.fn<(change: Partial<Settings>) => void>();
let isStill = false;

function Page({ now = 0 }: { readonly now?: number }) {
  const [snapshot, setSnapshot] = useState(createSample);
  const actions = {
    saveSettings: (change: Partial<Settings>) => {
      saveSettings(change);
      setSnapshot({ ...snapshot, settings: { ...snapshot.settings, ...change } });
    },
  } as ScreenProps["actions"];
  return <SettingsScreen health={readHealth(snapshot, now)} actions={actions} />;
}

beforeEach(() => {
  vi.useFakeTimers();
  isStill = false;
  vi.stubGlobal("matchMedia", () => ({ matches: isStill }));
  HTMLElement.prototype.setPointerCapture = () => {};
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 342, 206),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  saveSettings.mockClear();
});

function finger(minute: number, pointerId = 1) {
  const [clientX, clientY] = arcPoint(arcShare(minute));
  return { clientX, clientY, pointerId, button: 0 };
}

function openArc() {
  const { container, rerender } = render(<Page />);
  const find = (selector: string) => {
    const found = container.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`No ${selector}`);
    return found;
  };
  const { night } = sleepView(readHealth(createSample(), 0));
  return {
    night,
    rerender,
    grip: (name: "bed" | "wake") => find(`.sleep-grip.${name}`),
    sentence: () => find(".sentence").textContent,
    centre: () => find(".sleep-arc-centre").textContent,
    drawing: () => find(".arc-sleep").getAttribute("d"),
  };
}

const nextFrame = () => act(() => vi.advanceTimersByTime(17));
const comeToRest = () => act(() => vi.advanceTimersByTime(400));

test("keeps the sentence during a drag and changes it once on release", () => {
  const { night, grip, sentence, centre, drawing } = openArc();
  const [before, drawnBefore] = [sentence(), drawing()];
  fireEvent.pointerDown(grip("bed"), finger(night.bed));
  for (const by of [10, 20, 30, 40]) {
    fireEvent.pointerMove(grip("bed"), finger(night.bed + by));
    nextFrame();
  }
  expect(sentence()).toBe(before);
  expect(saveSettings).not.toHaveBeenCalled();
  expect(drawing()).not.toBe(drawnBefore);
  expect(centre()).toMatch(/^Ngủ lúc\d+:\d\d$/);

  fireEvent.pointerUp(grip("bed"), finger(night.bed + 46));
  comeToRest();
  expect(saveSettings).toHaveBeenCalledExactlyOnceWith({ targetMinutes: 390 });
  expect(sentence()).not.toBe(before);
  expect(centre()).toMatch(/^Dậy lúc/);
});

test("names the wake time it will save while the wake handle is held", () => {
  const { night, grip, centre } = openArc();
  fireEvent.pointerDown(grip("wake"), finger(night.wake));
  fireEvent.pointerMove(grip("wake"), finger(night.wake - 21));
  nextFrame();
  const live = centre();
  fireEvent.pointerUp(grip("wake"), finger(night.wake - 21));
  comeToRest();
  expect(centre()).toBe(live);
  expect(saveSettings).toHaveBeenCalledOnce();
});

test("a cancelled drag saves nothing and puts the arc back", () => {
  const { night, grip, sentence, centre, drawing } = openArc();
  const before = [sentence(), centre(), drawing()];
  fireEvent.pointerDown(grip("wake"), finger(night.wake));
  fireEvent.pointerMove(grip("wake"), finger(night.wake - 60));
  nextFrame();
  fireEvent.pointerCancel(grip("wake"), finger(night.wake - 60));
  comeToRest();
  expect([sentence(), centre(), drawing()]).toEqual(before);
  expect(saveSettings).not.toHaveBeenCalled();
});

test("a drag let go near where it began saves nothing and returns to the step", () => {
  const { night, grip, drawing } = openArc();
  const before = drawing();
  fireEvent.pointerDown(grip("bed"), finger(night.bed));
  fireEvent.pointerMove(grip("bed"), finger(night.bed + 5));
  nextFrame();
  expect(drawing()).not.toBe(before);
  fireEvent.pointerUp(grip("bed"), finger(night.bed + 5));
  comeToRest();
  expect(drawing()).toBe(before);
  expect(saveSettings).not.toHaveBeenCalled();
});

test("a render in the middle of a drag leaves the arc under the finger", () => {
  const { night, grip, drawing, rerender } = openArc();
  fireEvent.pointerDown(grip("bed"), finger(night.bed));
  fireEvent.pointerMove(grip("bed"), finger(night.bed + 50));
  nextFrame();
  const held = drawing();
  rerender(<Page now={60_000} />);
  expect(drawing()).toBe(held);
});

test("a second finger neither moves nor drops the handle", () => {
  const { night, grip, drawing } = openArc();
  fireEvent.pointerDown(grip("bed"), finger(night.bed));
  const held = drawing();
  fireEvent.pointerDown(grip("wake"), finger(night.wake, 2));
  fireEvent.pointerMove(grip("wake"), finger(night.wake - 60, 2));
  fireEvent.pointerUp(grip("wake"), finger(night.wake - 60, 2));
  comeToRest();
  expect(drawing()).toBe(held);
  expect(saveSettings).not.toHaveBeenCalled();
});

test("glides to its step, or goes there at once under Reduce Motion", () => {
  const { night, grip, drawing } = openArc();
  const release = () => {
    fireEvent.pointerDown(grip("bed"), finger(night.bed));
    fireEvent.pointerUp(grip("bed"), finger(night.bed + 7));
    nextFrame();
    nextFrame();
    return drawing();
  };
  const before = drawing();
  expect(release()).not.toBe(before);
  comeToRest();
  isStill = true;
  expect(release()).toBe(before);
});

test("the steppers change the sentence at once and glide the arc", () => {
  const { sentence, drawing } = openArc();
  const [words, start] = [sentence(), drawing()];
  fireEvent.click(screen.getByRole("button", { name: "Thêm ngủ" }));
  expect(saveSettings).toHaveBeenCalledOnce();
  expect(sentence()).not.toBe(words);
  expect(drawing()).toBe(start);
  act(() => vi.advanceTimersByTime(64));
  const between = drawing();
  act(() => vi.advanceTimersByTime(300));
  const end = drawing();
  expect(new Set([start, between, end]).size).toBe(3);

  fireEvent.click(screen.getByRole("button", { name: "Bớt ngủ" }));
  act(() => vi.advanceTimersByTime(300));
  expect(drawing()).toBe(start);
});
