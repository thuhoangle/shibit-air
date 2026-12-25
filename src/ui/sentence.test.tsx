// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { Sentence } from "#app/derive/sentence.ts";
import { SentenceView } from "#app/ui/sentence.tsx";

const left = (days: number): Sentence => ["Còn ", { pill: `${days} ngày`, tone: "screen" }, "."];
const OTHER: Sentence = ["Chưa ghi kỳ nào."];

afterEach(cleanup);

const words = () => document.querySelector(".sentence:not(.leaving)");
const leaving = () => document.querySelector(".leaving");

test("a new value changes in place", () => {
  const { rerender } = render(<SentenceView sentence={left(10)} live />);
  rerender(<SentenceView sentence={left(9)} live />);
  expect(words()?.textContent).toBe("Còn 9 ngày.");
  expect(leaving()).toBeNull();
});

test("new wording fades over the old one, which nobody can read or tap", () => {
  const { rerender } = render(<SentenceView sentence={left(10)} live />);
  const before = words();
  rerender(<SentenceView sentence={OTHER} live />);
  expect(words()?.textContent).toBe("Chưa ghi kỳ nào.");
  expect(leaving()).toBe(before);
  expect(before?.getAttribute("aria-hidden")).toBe("true");
  expect(before?.hasAttribute("inert")).toBe(true);
  expect(document.querySelector("[aria-live]")?.contains(words())).toBe(true);
});

test("wording that changes again keeps each one fading, then drops the old ones", () => {
  const { rerender } = render(<SentenceView sentence={left(10)} />);
  rerender(<SentenceView sentence={OTHER} />);
  const second = words();
  rerender(<SentenceView sentence={left(8)} />);
  expect(second?.classList.contains("leaving")).toBe(true);
  expect(document.querySelectorAll(".leaving")).toHaveLength(2);
  const shown = words();
  if (!shown) throw new Error("no sentence");
  fireEvent.transitionEnd(shown);
  expect(leaving()).toBeNull();
  expect(words()?.textContent).toBe("Còn 8 ngày.");
});
