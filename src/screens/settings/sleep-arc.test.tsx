// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { arcClock, arcShare, sleepView, startDrag } from "#app/derive/settings.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { SettingsScreen } from "#app/screens/settings.tsx";
import { arcPoint } from "#app/ui/curve.ts";
import { createSample } from "#shared/sample.ts";
import { LIMITS, type Settings } from "#shared/settings.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const saveSettings = vi.fn<(change: Partial<Settings>) => void>();
let isStill = false;

const freeDay = (): Snapshot => ({ ...createSample(), busyTimes: [] });

type PageProps = { readonly now?: number; readonly create?: () => Snapshot };

function Page({ now = 0, create = createSample }: PageProps) {
  const [snapshot, setSnapshot] = useState(create);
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
  Element.prototype.setPointerCapture = () => {};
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

function openArc(create = createSample) {
  const { container, rerender } = render(<Page create={create} />);
  const find = (selector: string) => {
    const found = container.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`No ${selector}`);
    return found;
  };
  const { night } = sleepView(readHealth(create(), 0));
  return {
    night,
    find,
    rerender,
    grip: (name: "bed" | "wake") => find(`.sleep-grip.${name}`),
    band: () => find(".arc-hold"),
    both: () => [find(".centre-bed").textContent, find(".centre-wake").textContent],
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

test("saves a drag that ends where an event moved the handle in the meantime", () => {
  const sample = createSample();
  const by = 30;
  const later = (at: number) => at + by * 60_000;
  const busyTimes = sample.busyTimes.map((busy) => ({
    ...busy,
    start: later(busy.start),
    end: later(busy.end),
  }));
  const actions = { saveSettings } as unknown as ScreenProps["actions"];
  const screenOf = (snapshot: Snapshot) => (
    <SettingsScreen health={readHealth(snapshot, 0)} actions={actions} />
  );
  const { container, rerender } = render(screenOf(sample));
  const grip = container.querySelector(".sleep-grip.bed");
  if (!grip) throw new Error("No handle");
  const { bed } = sleepView(readHealth(sample, 0)).night;
  fireEvent.pointerDown(grip, finger(bed));
  rerender(screenOf({ ...sample, busyTimes }));
  expect(sleepView(readHealth({ ...sample, busyTimes }, 0)).night.bed).toBe(bed + by);
  fireEvent.pointerUp(grip, finger(bed + by));
  const targetMinutes = sample.settings.targetMinutes - by;
  expect(saveSettings).toHaveBeenCalledExactlyOnceWith({ targetMinutes });
});

test("a tap on the handle does not undo a change that arrived while it was held", () => {
  const { night, grip } = openArc();
  fireEvent.pointerDown(grip("bed"), finger(night.bed));
  fireEvent.click(screen.getByRole("button", { name: "Thêm ngủ" }));
  saveSettings.mockClear();
  fireEvent.pointerUp(grip("bed"), finger(night.bed));
  expect(saveSettings).not.toHaveBeenCalled();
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

test.each([
  ["Ngủ", "targetMinutes", "Bớt ngủ", "Thêm ngủ"],
  ["Chuẩn bị", "preparationMinutes", "Bớt chuẩn bị", "Thêm chuẩn bị"],
  ["Giờ dậy khi không có lịch sớm", "normalWakeMinute", "Dậy sớm hơn", "Dậy muộn hơn"],
] as const)("the %s stepper goes down and up by one step", (group, key, less, more) => {
  openArc();
  const { [key]: before } = createSample().settings;
  const stepper = within(screen.getByRole("group", { name: group }));
  fireEvent.click(stepper.getByRole("button", { name: less }));
  expect(saveSettings).toHaveBeenLastCalledWith({ [key]: before - LIMITS[key].step });
  fireEvent.click(stepper.getByRole("button", { name: more }));
  expect(saveSettings).toHaveBeenLastCalledWith({ [key]: before });
});

test.each([
  ["targetMinutes", "min", "Bớt ngủ", "Thêm ngủ"],
  ["targetMinutes", "max", "Thêm ngủ", "Bớt ngủ"],
  ["preparationMinutes", "min", "Bớt chuẩn bị", "Thêm chuẩn bị"],
  ["preparationMinutes", "max", "Thêm chuẩn bị", "Bớt chuẩn bị"],
  ["normalWakeMinute", "min", "Dậy sớm hơn", "Dậy muộn hơn"],
  ["normalWakeMinute", "max", "Dậy muộn hơn", "Dậy sớm hơn"],
] as const)("%s says when it reaches its %s", (key, end, outward, back) => {
  const { [end]: limit, step } = LIMITS[key];
  const beforeLimit = limit + (end === "min" ? step : -step);
  openArc(() => {
    const sample = createSample();
    return { ...sample, settings: { ...sample.settings, [key]: beforeLimit } };
  });
  const button = (name: string) => screen.getByRole("button", { name });
  const isAtEnd = (name: string) => button(name).getAttribute("aria-disabled") === "true";
  button(outward).focus();
  expect(isAtEnd(outward)).toBe(false);
  fireEvent.click(button(outward));
  expect(saveSettings).toHaveBeenLastCalledWith({ [key]: limit });
  expect(isAtEnd(outward)).toBe(true);
  expect(isAtEnd(back)).toBe(false);
  expect(document.activeElement).toBe(button(outward));

  fireEvent.click(button(outward));
  expect(saveSettings).toHaveBeenCalledOnce();
  fireEvent.click(button(back));
  expect(saveSettings).toHaveBeenLastCalledWith({ [key]: beforeLimit });
  expect(isAtEnd(outward)).toBe(false);
});

/** Length of the drawn night, which only depends on how far apart its two ends are. */
function drawnLength(path: string | null): number {
  const [x1 = 0, y1 = 0, , , , , , x2 = 0, y2 = 0] = (path?.match(/-?[\d.]+/g) ?? []).map(Number);
  return Math.hypot(x2 - x1, y2 - y1);
}

test.each([
  ["preparationMinutes", createSample],
  ["normalWakeMinute", freeDay],
] as const)("dragging the middle moves the whole night and saves %s once", (key, create) => {
  const { night, band, both, sentence, drawing } = openArc(create);
  const [words, length] = [sentence(), drawnLength(drawing())];
  const middle = (night.bed + night.wake) / 2;
  fireEvent.pointerDown(band(), finger(middle));
  for (const by of [-10, -20, -30]) {
    fireEvent.pointerMove(band(), finger(middle + by));
    nextFrame();
    expect(drawnLength(drawing())).toBeCloseTo(length, 0);
  }
  expect(both()).toEqual([`Ngủ ${arcClock(night.bed - 30)}`, `Dậy ${arcClock(night.wake - 30)}`]);
  expect(sentence()).toBe(words);
  expect(saveSettings).not.toHaveBeenCalled();

  fireEvent.pointerUp(band(), finger(middle - 30));
  comeToRest();
  expect(saveSettings).toHaveBeenCalledOnce();
  expect(Object.keys(saveSettings.mock.calls[0]?.[0] ?? {})).toEqual([key]);
  expect(both()).toEqual(["", ""]);
});

test.each([
  ["with an early event", createSample],
  ["on a free day", freeDay],
] as const)("the middle stops where the wake handle stops %s", (_, create) => {
  const { night, band, both } = openArc(create);
  const middle = (night.bed + night.wake) / 2;
  const { to } = startDrag(readHealth(create(), 0), "wake");
  fireEvent.pointerDown(band(), finger(middle));
  fireEvent.pointerMove(band(), finger(950));
  nextFrame();
  expect(both()[1]).toBe(`Dậy ${arcClock(to)}`);
});

test("a cancelled drag of the middle puts the night back", () => {
  const { night, band, centre, drawing } = openArc();
  const before = [centre(), drawing()];
  const middle = (night.bed + night.wake) / 2;
  fireEvent.pointerDown(band(), finger(middle));
  fireEvent.pointerMove(band(), finger(middle - 60));
  nextFrame();
  fireEvent.pointerCancel(band(), finger(middle - 60));
  comeToRest();
  expect([centre(), drawing()]).toEqual(before);
  expect(saveSettings).not.toHaveBeenCalled();
});

test("only a touch on the sleep section holds the page still", () => {
  const { band, find } = openArc();
  expect(fireEvent.touchStart(band())).toBe(false);
  expect(fireEvent.touchStart(find(".arc-base"))).toBe(true);
  expect(fireEvent.touchStart(find(".sleep-arc-centre"))).toBe(true);
});
