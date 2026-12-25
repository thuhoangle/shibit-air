import { useLayoutEffect, useRef } from "react";

const GLIDE = { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

const topOf = (element: Element) => element.getBoundingClientRect().top;

/**
 * Keeps a tapped control under the finger when the hero above it changes height. Call the
 * returned function with something around the control, right before the change.
 */
export function useSteady(): (anchor: Element | null) => void {
  const held = useRef<{ readonly anchor: Element; readonly top: number } | null>(null);
  useLayoutEffect(() => {
    if (!held.current) return;
    const { anchor, top } = held.current;
    held.current = null;
    if (!anchor.isConnected) return;
    const moved = topOf(anchor) - top;
    // Safari reports a scroll past the top as done before it stops there, so measuring again lies.
    const scrolled = Math.max(moved, -window.scrollY);
    if (scrolled !== 0) window.scrollBy(0, scrolled);
    // What the page cannot scroll, the hero keeps as height.
    const missing = scrolled - moved;
    const hero = anchor.closest(".screen")?.querySelector<HTMLElement>(".hero");
    if (missing > 0.5 && hero && !hero.contains(anchor)) {
      hero.style.minHeight = `${hero.getBoundingClientRect().height + missing}px`;
    }
  });
  return (anchor) => {
    held.current = anchor && { anchor, top: topOf(anchor) };
    // A tap that renders nothing must not move the page at some later render.
    requestAnimationFrame(() => {
      held.current = null;
    });
  };
}

/** Slides elements to their new place after a change they were passed in right before. */
export function useGlide(): (elements: Iterable<Element>) => void {
  const tops = useRef<ReadonlyMap<Element, number> | null>(null);
  useLayoutEffect(() => {
    if (!tops.current) return;
    const before = tops.current;
    tops.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [element, top] of before) {
      const moved = element.isConnected ? top - topOf(element) : 0;
      if (moved !== 0) element.animate({ translate: [`0 ${moved}px`, "0 0"] }, GLIDE);
    }
  });
  return (elements) => {
    const hero = document.querySelector<HTMLElement>(".hero");
    const before = new Map([...elements].map((element) => [element, topOf(element)]));
    // Room kept by `useSteady` is given back here, as part of the slide.
    hero?.style.removeProperty("min-height");
    tops.current = before;
  };
}
