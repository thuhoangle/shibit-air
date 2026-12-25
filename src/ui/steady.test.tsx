// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { useGlide, useSteady } from "#app/ui/steady.ts";

const HERO = { tall: 400, short: 214 };

const heroHeight = () => {
  const hero = document.querySelector<HTMLElement>(".hero");
  const natural = hero?.dataset["size"] === "short" ? HERO.short : HERO.tall;
  return Math.max(natural, Number.parseFloat(hero?.style.minHeight || "0"));
};

/** Lays the page out as a browser would: the button sits under the hero, less the scroll. */
function layOut({ scrolled }: { readonly scrolled: number }) {
  let scroll = scrolled;
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => scroll);
  vi.spyOn(window, "scrollBy").mockImplementation((...args: unknown[]) => {
    expect(scroll + Number(args[1])).toBeGreaterThanOrEqual(0);
    scroll += Number(args[1]);
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const isHero = this.classList.contains("hero");
    return new DOMRect(0, (isHero ? 0 : heroHeight()) - scroll, 390, isHero ? heroHeight() : 50);
  });
  return { scroll: () => scroll, top: () => heroHeight() - scroll };
}

function Page() {
  const [isShort, setIsShort] = useState(false);
  const hold = useSteady();
  return (
    <main className="screen">
      <section className="hero" data-size={isShort ? "short" : "tall"} />
      <button
        type="button"
        onClick={({ currentTarget }) => {
          hold(currentTarget);
          setIsShort(!isShort);
        }}
      >
        Đổi
      </button>
    </main>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const minHeight = () => document.querySelector<HTMLElement>(".hero")?.style.minHeight;

test.each([
  { scrolled: 300, scroll: 114, kept: "" },
  { scrolled: 100, scroll: 0, kept: "300px" },
  { scrolled: 0, scroll: 0, kept: "400px" },
])("the control stays put when scrolled by $scrolled", ({ scrolled, scroll, kept }) => {
  const page = layOut({ scrolled });
  render(<Page />);
  const before = page.top();
  fireEvent.click(screen.getByRole("button"));
  expect(page.top()).toBe(before);
  expect(page.scroll()).toBe(scroll);
  expect(minHeight()).toBe(kept);

  fireEvent.click(screen.getByRole("button"));
  expect(page.top()).toBe(before);
});

function List() {
  const [items, setItems] = useState(["a", "b", "c"]);
  const glide = useGlide();
  return (
    <ul>
      {items.map((item, index) => (
        <li key={item} data-top={index * 100}>
          <button
            type="button"
            onClick={({ currentTarget }) => {
              glide(currentTarget.closest("ul")?.children ?? []);
              setItems(items.filter((other) => other !== item));
            }}
          >
            {item}
          </button>
        </li>
      ))}
    </ul>
  );
}

test("only what moved slides to its new place", () => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return new DOMRect(0, Number(this.getAttribute("data-top")), 390, 90);
  });
  const slides: unknown[] = [];
  Element.prototype.animate = function (this: Element, frames: unknown) {
    slides.push([this.textContent, frames]);
    return {} as Animation;
  };
  render(<List />);
  fireEvent.click(screen.getByRole("button", { name: "b" }));
  expect(slides).toEqual([["c", { translate: ["0 100px", "0 0"] }]]);
});
