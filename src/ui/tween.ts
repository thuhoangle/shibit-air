import { useEffect, useState } from "react";

const DURATION_MS = 240;
/** The same curve as `--ease-out`, for the parts CSS cannot move in Safari. */
const easeOut = (share: number) => 1 - (1 - share) ** 5;

export const isMotionReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Reports the eased share of the way on every frame, and returns how to stop. */
export function tween(onShare: (share: number) => void): () => void {
  const start = performance.now();
  let frame = 0;
  const step = () => {
    const passed = Math.min(1, (performance.now() - start) / DURATION_MS);
    onShare(easeOut(passed));
    if (passed < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

type Move = {
  readonly from: number;
  readonly to: number;
  readonly share: number;
  readonly count: number;
};

const placeOf = ({ from, to, share }: Move) => (share >= 1 ? to : from + (to - from) * share);

/** Follows a number from wherever it is on screen. */
export function useTween(target: number): number {
  const [move, setMove] = useState<Move>({ from: target, to: target, share: 1, count: 0 });
  let current = move;
  if (move.to !== target) {
    current = {
      from: placeOf(move),
      to: target,
      share: isMotionReduced() ? 1 : 0,
      count: move.count + 1,
    };
    setMove(current);
  }
  const { count } = current;
  useEffect(() => {
    if (count === 0 || isMotionReduced()) return undefined;
    return tween((share) => setMove((last) => ({ ...last, share })));
  }, [count]);
  return placeOf(current);
}
