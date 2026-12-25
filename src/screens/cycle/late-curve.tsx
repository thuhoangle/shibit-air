import type { LateCycle } from "#app/derive/cycle-late.ts";
import { smoothPath } from "#app/ui/curve.ts";

const HEIGHT = 176;
/** Room a due label needs on its left, or it would leave the screen. */
const LABEL_ROOM = 150;

export function LateCurve({ late }: { readonly late: LateCycle }) {
  const { curve, dueLabel, startDate, todayDate } = late;
  if (!curve) return null;
  const { points, dueX, today } = curve;
  const isEarly = dueX < LABEL_ROOM;
  const line = smoothPath(points);
  const firstX = points[0]?.[0] ?? 0;
  return (
    <>
      <svg
        className="fluid cycle-curve"
        role="img"
        aria-label={`Nhiệt độ da từ ${startDate} đến hôm nay ${todayDate}. ${dueLabel}.`}
        viewBox={`0 0 390 ${HEIGHT}`}
      >
        <defs>
          <linearGradient id="late-colours">
            <stop offset="0" stopColor="#ee3f86" />
            <stop offset="0.2" stopColor="#ff8fbb" />
            <stop offset="1" stopColor="#ffb3cd" />
          </linearGradient>
          <linearGradient id="late-fade-ink" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <mask id="late-fade">
            <rect width="390" height={HEIGHT} fill="url(#late-fade-ink)" />
          </mask>
        </defs>
        <path
          d={`${line}V${HEIGHT}H${firstX.toFixed(1)}Z`}
          fill="url(#late-colours)"
          opacity="0.7"
          mask="url(#late-fade)"
        />
        <path className="cycle-line" d={line} />
        <path className="cycle-due" d={`M${dueX} 26V150`} />
        <text x={isEarly ? dueX - 4 : dueX + 4} y="14" textAnchor={isEarly ? "start" : "end"}>
          {dueLabel}
        </text>
        {today && <circle className="cycle-dot" cx={today[0]} cy={today[1]} r="10" />}
      </svg>
      <div className="cycle-ends" aria-hidden="true">
        <span>{startDate}</span>
        <strong>Hôm nay {todayDate}</strong>
      </div>
    </>
  );
}
