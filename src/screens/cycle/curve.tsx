import type { CurveView } from "#app/derive/cycle-view.ts";
import type { PhaseId } from "#app/derive/cycle.ts";
import { type Point, smoothPath, smoothPathHeight } from "#app/ui/curve.ts";
import { useTween } from "#app/ui/tween.ts";

const WIDTH = 390;
const HEIGHT = 176;
/** Keeps the whole dot, with its outline, on the screen on the first and last day. */
const DOT_ROOM = 12.5;

type Props = { readonly curve: CurveView; readonly phase: PhaseId };

/** Colours follow the phases, so they move with the length of the cycle. */
function stopsFor({ phases, heights }: CurveView) {
  const share = (day: number) => day / heights.length;
  const ovulation = phases.find(({ id }) => id === "ovulation");
  const from = ovulation ? share(ovulation.first) : 0.46;
  const to = ovulation ? share(ovulation.last) : 0.56;
  return [
    { at: 0, color: "#ee3f86" },
    { at: Math.min(share(4.5), from), color: "#ff6fa6" },
    { at: Math.min(share(8.5), from), color: "#ff9cc4" },
    { at: from, color: "#a585f2" },
    { at: to, color: "#a585f2" },
    { at: to + (1 - to) * 0.36, color: "#ff9a9f" },
    { at: 1, color: "#ff8f94" },
  ];
}

function CurveFills({ line }: { readonly line: string }) {
  const area = `${line}V${HEIGHT}H0Z`;
  return (
    <>
      <g mask="url(#cycle-fade)">
        <path d={area} fill="url(#cycle-colours)" opacity="0.32" />
        <path d={area} fill="url(#cycle-colours)" opacity="0.85" clipPath="url(#cycle-past)" />
      </g>
      <path className="cycle-line ahead" d={line} />
      <path className="cycle-line" d={line} clipPath="url(#cycle-past)" />
    </>
  );
}

function CurveDefinitions({ curve, x }: { readonly curve: CurveView; readonly x: number }) {
  return (
    <defs>
      <linearGradient id="cycle-colours">
        {stopsFor(curve).map(({ at, color }) => (
          <stop key={`${color}-${at}`} offset={at} stopColor={color} />
        ))}
      </linearGradient>
      <linearGradient id="cycle-fade-ink" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
      <mask id="cycle-fade">
        <rect width={WIDTH} height={HEIGHT} fill="url(#cycle-fade-ink)" />
      </mask>
      <clipPath id="cycle-past">
        <rect y="-10" width={x} height="200" />
      </clipPath>
    </defs>
  );
}

export function CycleCurve({ curve, phase }: Props) {
  const { heights, day, ovulationDay, ovulationDate, nextDate, labels } = curve;
  const step = WIDTH / heights.length;
  const pointOn = (place: number): Point => [(place - 0.5) * step, heights[place - 1] ?? 0];
  // A shorter cycle can follow while the dot is still on its way from a later day.
  const seenDay = Math.min(useTween(day), heights.length);
  const [ovulationX, ovulationY] = pointOn(ovulationDay);
  const [, startY] = pointOn(1);
  const [endX, endY] = pointOn(heights.length);
  const points = heights.map((_, index) => pointOn(index + 1));
  const columns = labels.map(({ days }) => `minmax(max-content, ${days}fr)`).join(" ");
  const edgeToEdge: Point[] = [[0, startY], ...points, [WIDTH, endY]];
  const line = smoothPath(edgeToEdge);
  const dayX = (seenDay - 0.5) * step;
  const x = Math.max(DOT_ROOM, Math.min(WIDTH - DOT_ROOM, dayX));
  const y = smoothPathHeight(edgeToEdge, dayX);
  return (
    <>
      <svg
        className="fluid cycle-curve"
        role="img"
        aria-label={`Nhiệt độ da theo ${heights.length} ngày của chu kỳ, đang xem ngày ${day}. Rụng trứng ước tính ${ovulationDate}, kỳ sau ${nextDate}.`}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      >
        <CurveDefinitions curve={curve} x={x} />
        <CurveFills line={line} />
        <circle className="cycle-mark" cx={ovulationX} cy={ovulationY} r="5" />
        <text x={ovulationX - 2} y={ovulationY - 16} textAnchor="end">
          {ovulationDate}
        </text>
        <circle className="cycle-mark next" cx={endX - 2} cy={endY} r="5" />
        <text x="384" y={endY + 26} textAnchor="end">
          {nextDate}
        </text>
        <circle className={`cycle-dot phase-${phase}`} cx={x} cy={y} r="10" />
      </svg>
      <div className="cycle-phases" aria-hidden="true" style={{ gridTemplateColumns: columns }}>
        {labels.map(({ id, name }) => (
          <span key={id} className={id === phase ? "current" : ""} data-name={name}>
            {name}
          </span>
        ))}
      </div>
    </>
  );
}
