import { type RefObject, useLayoutEffect, useRef } from "react";
import { isMotionReduced } from "#app/ui/tween.ts";

const SETTLE = { duration: 150, easing: "ease-out" };

/**
 * Eases new content in where it stands, when `version` changes. It never starts from nothing, so
 * fast taps do not blink.
 */
export function useSettle(version: string | undefined): RefObject<HTMLElement | null> {
  const box = useRef<HTMLElement>(null);
  const seen = useRef(version);
  useLayoutEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    if (isMotionReduced()) return;
    for (const part of box.current?.children ?? []) part.animate({ opacity: [0.35, 1] }, SETTLE);
  }, [version]);
  return box;
}
