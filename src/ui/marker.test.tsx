// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Marker } from "#app/ui/marker.tsx";

afterEach(cleanup);

const marker = () => {
  const element = document.querySelector<HTMLElement>(".marker");
  if (!element) throw new Error("no marker");
  return element;
};
const slides = () => marker().classList.contains("slides");

test("the first choice shows without sliding, the next one slides", () => {
  const { rerender } = render(<Marker column={1} />);
  expect(slides()).toBe(false);
  expect(marker().style.opacity).toBe("1");
  rerender(<Marker column={2} row={1} />);
  expect(slides()).toBe(true);
  expect(marker().style.translate).toContain("2 *");
});

test("clearing the choice fades it where it is, and a new one never slides from there", () => {
  const { rerender } = render(<Marker column={1} />);
  const before = marker().style.translate;
  rerender(<Marker column={null} />);
  expect(marker().style.opacity).toBe("0");
  expect(marker().style.translate).toBe(before);
  rerender(<Marker column={3} />);
  expect(marker().style.opacity).toBe("1");
  expect(slides()).toBe(false);
});

test("the names on the highlight move against it, one step for one step", () => {
  const { rerender } = render(<Marker column={0} labels={["A", "B", "C"]} />);
  rerender(<Marker column={2} labels={["A", "B", "C"]} />);
  const names = marker().querySelector<HTMLElement>(".marker-labels");
  expect(marker().style.translate).toMatch(/^calc\(2 \*/);
  expect(names?.style.translate).toMatch(/^calc\(-2 \*/);
  expect(marker().classList.contains("slides")).toBe(true);
});
