// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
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
  expect(words()?.hasAttribute("data-turn")).toBe(false);
  expect(leaving()).toBeNull();
});

test("new wording fades over the old one, which nobody can read or tap", () => {
  const { rerender } = render(<SentenceView sentence={left(10)} live />);
  const live = words();
  rerender(<SentenceView sentence={OTHER} live />);
  expect(words()).toBe(live);
  expect(live?.textContent).toBe("Chưa ghi kỳ nào.");
  expect(leaving()?.textContent).toBe("Còn 10 ngày.");
  expect(leaving()?.getAttribute("aria-hidden")).toBe("true");
  expect(leaving()?.hasAttribute("inert")).toBe(true);

  const first = live?.getAttribute("data-turn");
  rerender(<SentenceView sentence={left(8)} live />);
  expect(live?.getAttribute("data-turn")).not.toBe(first);
  expect(leaving()?.textContent).toBe("Chưa ghi kỳ nào.");
});
