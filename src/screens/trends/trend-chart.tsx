import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import type { LocalDate } from "tinh-toan";
import { CHART, type ChartNight, type TrendChart } from "#app/derive/trends.ts";

type Props = {
  readonly chart: TrendChart;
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

function Drawing({ chart, picked }: Pick<Props, "chart" | "picked">) {
  const { nights, line, band } = chart;
  return (
    <svg
      role="img"
      aria-label={`Từng đêm trong 14 đêm. ${chart.headline}.`}
      className="fluid"
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
    >
      {band && (
        <rect
          className="trend-band"
          x="0"
          y={band.y}
          width={CHART.width}
          height={band.height}
          rx="12"
        />
      )}
      <path className="trend-line" d={line} />
      {nights.map(({ date, x, y, outside }) => {
        const radius = outside ? 6.5 : 4.5;
        return (
          <circle
            key={date}
            className={outside ? "outside" : "inside"}
            cx={x}
            cy={y}
            r={date === picked ? 9 : radius}
          />
        );
      })}
    </svg>
  );
}

/** Touch picks on the drawing; the slider under it serves the keyboard and VoiceOver. */
function useTouchPick({ chart, picked, onPick }: Props) {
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

export function TrendChartView({ chart, picked, onPick }: Props) {
  const { nights } = chart;
  const touch = useTouchPick({ chart, picked, onPick });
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
      <Drawing chart={chart} picked={picked} />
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
