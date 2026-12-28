import { useLayoutEffect, useSyncExternalStore } from "react";

/** The CSS decides who scrolls: a box in the installed iPhone app, the document elsewhere. */
function scrollingBox(): Element | null {
  const box = document.querySelector(".scroller");
  return box && getComputedStyle(box).overflowY !== "visible" ? box : null;
}

export const pageTop = (): number => scrollingBox()?.scrollTop ?? window.scrollY;

export function scrollPageBy(distance: number): void {
  const box = scrollingBox();
  // Safari moves a box twice as far as scrollBy asks.
  if (box) box.scrollTo(0, box.scrollTop + distance);
  else window.scrollBy(0, distance);
}

export function scrollPageToTop(): void {
  (scrollingBox() ?? window).scrollTo(0, 0);
}

const entryKey = (): string | undefined => window.history.state?.key;

const tops = new Map<string | undefined, number>();
let shownEntry = entryKey();
let topToRestore: number | null = null;

/** Adds a step to the history that remembers where the page was scrolled. */
export function pushEntry(url: string): void {
  tops.set(entryKey(), pageTop());
  shownEntry = String(Math.random());
  window.history.pushState({ key: shownEntry }, "", url);
}

window.addEventListener("popstate", () => {
  tops.set(shownEntry, pageTop());
  shownEntry = entryKey();
  topToRestore = tops.get(shownEntry) ?? 0;
});

function subscribe(listener: () => void): () => void {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

/** Does for the scrolling box what the browser does for the document on Back and Forward. */
export function useScrollRestoration(): void {
  useSyncExternalStore(subscribe, entryKey);
  useLayoutEffect(() => {
    if (topToRestore !== null) scrollingBox()?.scrollTo(0, topToRestore);
    topToRestore = null;
  });
}
