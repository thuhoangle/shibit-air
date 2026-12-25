import { useEffect, useState } from "react";
import { type TrendChart, linePath } from "#app/derive/trends.ts";
import { isMotionReduced, tween } from "#app/ui/tween.ts";

const radiusOf = (outside: boolean) => (outside ? 6.5 : 4.5);

type Dot = {
  readonly date: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly outside: boolean;
};
export type Shape = {
  readonly dots: readonly Dot[];
  readonly band: { readonly y: number; readonly height: number } | null;
};

const shapeOf = ({ nights, band }: TrendChart): Shape => ({
  dots: nights.map(({ date, x, y, outside }) => ({
    date,
    x,
    y,
    outside,
    radius: radiusOf(outside),
  })),
  band,
});

/** Both shapes must hold the same nights. */
export function blend(from: Shape, to: Shape, share: number): Shape {
  if (share >= 1) return to;
  const mix = (before: number, after: number) => before + (after - before) * share;
  return {
    dots: to.dots.map((dot, index) => {
      const { y, radius } = from.dots[index] ?? dot;
      return { ...dot, y: mix(y, dot.y), radius: mix(radius, dot.radius) };
    }),
    band:
      from.band && to.band
        ? {
            y: mix(from.band.y, to.band.y),
            height: mix(from.band.height, to.band.height),
          }
        : to.band,
  };
}

export const lineOf = ({ dots }: Shape): string => linePath(dots);

type Motion = {
  readonly metric: string;
  readonly to: Shape;
  readonly from: Shape;
  readonly share: number;
  readonly count: number;
};

/** Moves the drawing to another metric from wherever it is; new values of one metric just show. */
export function useMorph(chart: TrendChart, metric: string): Shape {
  const [seen, setSeen] = useState(chart);
  const [motion, setMotion] = useState<Motion>(() => {
    const shape = shapeOf(chart);
    return { metric, to: shape, from: shape, share: 1, count: 0 };
  });
  let current = motion;
  if (seen !== chart) {
    const to = shapeOf(chart);
    current =
      motion.metric === metric
        ? { ...motion, to }
        : {
            metric,
            to,
            from: blend(motion.from, motion.to, motion.share),
            share: isMotionReduced() ? 1 : 0,
            count: motion.count + 1,
          };
    setSeen(chart);
    setMotion(current);
  }
  const { count } = current;
  useEffect(() => {
    if (count === 0 || isMotionReduced()) return undefined;
    return tween((share) => setMotion((last) => ({ ...last, share })));
  }, [count]);
  return blend(current.from, current.to, current.share);
}
