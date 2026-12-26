import { expect, test } from "vitest";
import { type NamedEvent, nameStretch } from "#worker/name-stretch.ts";

const event = (start: number, end: number, title: string | null = "A"): NamedEvent => ({
  start,
  end,
  title,
});
const piece = (
  start: number,
  end: number,
  titles: readonly string[],
  starting: readonly string[] | null = titles,
) => ({ start, end, titles, starting });

test("gives back-to-back events a piece each", () => {
  expect(nameStretch([0, 60], [event(0, 30), event(30, 60, "B")])).toEqual([
    piece(0, 30, ["A"]),
    piece(30, 60, ["B"]),
  ]);
});

test("names every event of an overlap once, in the order given", () => {
  const events = [event(0, 40), event(20, 60, "B"), event(20, 40)];
  expect(nameStretch([0, 60], events)).toEqual([
    piece(0, 20, ["A"]),
    piece(20, 40, ["A", "B"], ["B", "A"]),
    piece(40, 60, ["B"], null),
  ]);
});

test("leaves time that no named event covers without a name", () => {
  expect(nameStretch([0, 60], [event(10, 20), event(30, 40, null)])).toEqual([
    piece(0, 10, []),
    piece(10, 20, ["A"]),
    piece(20, 30, [], null),
    piece(30, 40, []),
    piece(40, 60, [], null),
  ]);
});

test("ignores events outside the stretch and keeps longer ones within it", () => {
  expect(nameStretch([10, 20], [event(0, 10), event(20, 30)])).toEqual([]);
  expect(nameStretch([10, 20], [event(0, 30)])).toEqual([piece(10, 20, ["A"])]);
});

test("tells an event that starts from one that goes on", () => {
  expect(nameStretch([0, 60], [event(0, 30), event(30, 60)])).toEqual([
    piece(0, 30, ["A"]),
    piece(30, 60, ["A"]),
  ]);
  expect(nameStretch([0, 60], [event(0, 60, null), event(20, 40)])).toEqual([
    piece(0, 20, []),
    piece(20, 40, ["A"]),
    piece(40, 60, [], null),
  ]);
  expect(nameStretch([0, 60], [event(0, 60), event(20, 40, null)])).toEqual([
    piece(0, 20, ["A"]),
    piece(20, 40, ["A"], []),
    piece(40, 60, ["A"], null),
  ]);
});

test("the pieces always cover exactly the stretch", () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const pick = (step: number) => (seed * 7919 * (step + 3) + step * 104_729) % 97;
    const events = Array.from({ length: 1 + (seed % 6) }, (_, index) => {
      const start = pick(index * 2);
      return event(start, start + 1 + (pick(index * 2 + 1) % 40), String(index));
    });
    const pieces = nameStretch([20, 70], events);
    if (pieces.length === 0) continue;
    expect(pieces[0]?.start).toBe(20);
    expect(pieces.at(-1)?.end).toBe(70);
    expect(pieces.every(({ start, end }) => end > start)).toBe(true);
    expect(pieces.slice(1).every(({ start }, index) => start === pieces[index]?.end)).toBe(true);
  }
});
