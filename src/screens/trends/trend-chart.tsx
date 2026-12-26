import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import type { LocalDate } from "tinh-toan";
import { CHART, type ChartNight, type TrendChart, type TrendMetric } from "#app/derive/trends.ts";
import { lineOf, useMorph } from "#app/screens/trends/use-morph.ts";

export type ChartView = { readonly metric: TrendMetric; readonly chart: TrendChart };

type Props = {
  readonly view: ChartView;
  readonly picked: LocalDate | null;
  readonly onPick: (date: LocalDate | null) => void;
};

type Press = {
  readonly before: LocalDate | null;
  readonly touched: LocalDate;
  readonly startX: number;
  waiting: ReturnType<typeof setTimeout>;
  lastY: number;
  moved: boolean;
};

const TAP_SLOP = 6;
/** How long a finger rests before it picks: iOS needs about 250 ms to claim a slow scroll. */
const REST_MS = 100;

function nearestNight(nights: readonly ChartNight[], x: number): ChartNight | undefined {
  return nights.toSorted((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
}

type DrawingProps = Pick<Props, "picked"> & {
  readonly view: ChartView;
  readonly isShown: boolean;
};

function Drawing({ view, isShown, picked }: DrawingProps) {
  const { chart, metric } = view;
  const shape = useMorph(chart, metric);
  return (
    <svg
      role="img"
      aria-label={`Từng đêm trong 14 đêm. ${chart.headline}.`}
      aria-hidden={!isShown}
      data-theme={metric}
      className="fluid"
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
    >
      {shape.band && (
        <rect
          className="trend-band"
          x="0"
          y={shape.band.y}
          width={CHART.width}
          height={shape.band.height}
          rx="12"
        />
      )}
      {chart.waiting.map((x) => (
        <circle key={x} className="waiting-night" cx={x} cy={CHART.height / 2} r="4.5" />
      ))}
      <path className="trend-line" d={lineOf(shape)} />
      {shape.dots.map(({ date, x, y, radius, outside }) => (
        <circle
          key={date}
          className={outside ? "outside" : "inside"}
          cx={x}
          cy={y}
          r={date === picked ? 9 : radius}
        />
      ))}
    </svg>
  );
}

/** Metrics with the same nights share a drawing and move; the others fade over each other. */
const nightsKey = ({ nights, band }: TrendChart): string =>
  [band ? "band" : "none", ...nights.map(({ date }) => date)].join();

function useDrawings(view: ChartView): ReadonlyMap<string, ChartView> {
  const [drawings, setDrawings] = useState<ReadonlyMap<string, ChartView>>(new Map());
  const key = nightsKey(view.chart);
  if (drawings.get(key)?.chart === view.chart) return drawings;
  const next = new Map(drawings).set(key, view);
  setDrawings(next);
  return next;
}

/** Touch picks on the drawing; the slider under it serves the keyboard and VoiceOver. */
function useTouchPick({ view: { chart }, picked, onPick }: Props) {
  const press = useRef<Press | null>(null);

  const nightAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * CHART.width;
    return nearestNight(chart.nights, x)?.date ?? null;
  };
  const pickAtRest = (date: LocalDate) => setTimeout(() => onPick(date), REST_MS);
  return {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      const touched = nightAt(event);
      if (!event.isPrimary || event.button !== 0 || !touched) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      press.current = {
        before: picked,
        touched,
        startX: event.clientX,
        lastY: event.clientY,
        waiting: pickAtRest(touched),
        moved: false,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const current = press.current;
      if (!current) return;
      if (Math.abs(event.clientX - current.startX) > TAP_SLOP) current.moved = true;
      if (current.moved) {
        clearTimeout(current.waiting);
        onPick(nightAt(event));
      } else if (Math.abs(event.clientY - current.lastY) >= 1) {
        clearTimeout(current.waiting);
        current.lastY = event.clientY;
        current.waiting = pickAtRest(current.touched);
      }
    },
    onPointerUp: () => {
      const current = press.current;
      press.current = null;
      if (!current) return;
      clearTimeout(current.waiting);
      if (!current.moved) onPick(current.before === current.touched ? null : current.touched);
    },
    onPointerCancel: () => {
      const current = press.current;
      press.current = null;
      if (!current) return;
      clearTimeout(current.waiting);
      onPick(current.before);
    },
  };
}

export function TrendChartView({ view, picked, onPick }: Props) {
  const { chart } = view;
  const { nights } = chart;
  const touch = useTouchPick({ view, picked, onPick });
  const drawings = useDrawings(view);
  const last = nights.length - 1;
  const index = nights.findIndex(({ date }) => date === picked);
  const night = nights[index];

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") onPick(null);
    if (index !== -1 || !event.key.startsWith("Arrow")) return;
    event.preventDefault();
    onPick(nights[last]?.date ?? null);
  };
  return (
    <div className="trend-chart" {...touch}>
      <div className="faces">
        {[...drawings].map(([key, drawing]) => (
          <Drawing key={key} view={drawing} isShown={drawing.chart === chart} picked={picked} />
        ))}
      </div>
      <input
        type="range"
        aria-label="Chọn đêm"
        aria-valuetext={night?.spoken ?? chart.headline}
        min={0}
        max={last}
        value={index === -1 ? last : index}
        onChange={(event) => onPick(nights[Number(event.target.value)]?.date ?? null)}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
