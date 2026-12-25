import { useLayoutEffect, useRef } from "react";
import { type Path, arrivedByLink } from "#app/ui/router.ts";
import { isMotionReduced, tween } from "#app/ui/tween.ts";

// Not the hero itself: on some screens it paints the sky.
const CONTENT = ".hero > *, .screen > :not(.hero, .sky)";
const FAINT = 0.3;

/**
 * Fades in the content of a screen opened by a tap. Its sky is there at once.
 * Drawn from here because a CSS or WAAPI fade gets its own layer in Safari, which stays empty
 * for a frame where the last screen had scrolled past.
 */
export function usePageFade(path: Path): void {
  const seen = useRef(path);
  useLayoutEffect(() => {
    if (seen.current === path) return undefined;
    seen.current = path;
    if (!arrivedByLink() || isMotionReduced()) return undefined;
    const parts = document.querySelectorAll<HTMLElement>(CONTENT);
    const show = (share: number) => {
      const opacity = share < 1 ? String(FAINT + (1 - FAINT) * share) : "";
      for (const part of parts) part.style.opacity = opacity;
    };
    show(0);
    const stop = tween(show);
    return () => {
      stop();
      show(1);
    };
  }, [path]);
}
