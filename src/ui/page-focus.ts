import { useLayoutEffect, useRef } from "react";
import { type Path, isFollowedLinkGone } from "#app/ui/router.ts";

/** Moves focus to the heading of a new screen when the link to it went away with the old one. */
export function usePageFocus(path: Path): void {
  const seen = useRef(path);
  useLayoutEffect(() => {
    if (seen.current === path) return;
    seen.current = path;
    if (!isFollowedLinkGone() || document.activeElement !== document.body) return;
    document.querySelector("h1")?.focus({ preventScroll: true });
  }, [path]);
}
