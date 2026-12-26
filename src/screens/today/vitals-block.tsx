import type { ReactNode } from "react";
import type { Health } from "#app/derive/health.ts";
import { type ChartArea, type VitalCard, readVitalCard } from "#app/derive/vital-card.ts";
import { type Point, smoothPath } from "#app/ui/curve.ts";
import { Link } from "#app/ui/link.tsx";

const RESTING_AREA: ChartArea = {
  nights: 7,
  left: 8,
  right: 143,
  bandTop: 100,
  bandHeight: 35.7,
  lowest: 142,
};
const HRV_AREA: ChartArea = {
  nights: 14,
  left: 5,
  right: 152,
  bandTop: 84.8,
  bandHeight: 32.6,
  lowest: 135,
};

/** Splits at missing nights, so the line never crosses a night that has no reading. */
function unbrokenRuns(points: readonly (Point | null)[]): Point[][] {
  const runs: Point[][] = [[]];
  for (const point of points) {
    if (point) runs.at(-1)?.push(point);
    else runs.push([]);
  }
  return runs.filter((run) => run.length > 0);
}

function LastDot({
  point,
  isUnusual,
}: {
  readonly point: Point | null;
  readonly isUnusual: boolean;
}) {
  if (!point) return null;
  return (
    <circle className={isUnusual ? "last unusual" : "last"} cx={point[0]} cy={point[1]} r="7" />
  );
}

type VitalProps = {
  readonly name: string;
  readonly unit: string;
  readonly card: VitalCard;
  readonly search: string;
  readonly className: string;
  readonly chart: ReactNode;
};

function Vital({ name, unit, card, search, className, chart }: VitalProps) {
  return (
    <Link to="/xu-huong" search={search} className={`vital ${className}`}>
      <svg
        className="vital-chart"
        role="img"
        aria-label={`${name} các đêm gần đây`}
        width="168"
        height="150"
        viewBox="0 0 168 150"
      >
        {chart}
        <LastDot point={card.points.at(-1) ?? null} isUnusual={card.isUnusual} />
      </svg>
      <span className="vital-head">
        <span>{name}</span>
        <span className={card.isUnusual ? "verdict unusual" : "verdict"}>{card.verdict}</span>
      </span>
      <span className="vital-value">
        {card.value ?? "Chưa có"}
        {card.value !== null && <span className="unit"> {unit}</span>}
      </span>
      <span className="vital-usual">{card.usual}</span>
    </Link>
  );
}

export function VitalsBlock({ health }: { readonly health: Health }) {
  const resting = readVitalCard(health, "restingHeartRate", RESTING_AREA);
  const hrv = readVitalCard(health, "hrv", HRV_AREA);
  return (
    <div className="vitals">
      <Vital
        name="Tim nghỉ"
        unit="bpm"
        card={resting}
        search="?chi-so=tim-nghi"
        className="resting"
        chart={
          <>
            {resting.hasBand && <rect className="band" x="-60" y="100" width="228" height="35.7" />}
            {unbrokenRuns(resting.points).map((run) => (
              <path key={run[0]?.[0]} className="vital-line" d={smoothPath(run)} />
            ))}
          </>
        }
      />
      <Vital
        name="HRV"
        unit="ms"
        card={hrv}
        search="?chi-so=hrv"
        className="hrv"
        chart={
          <>
            {hrv.hasBand && (
              <rect className="band" x="0" y="84.8" width="188" height="32.6" rx="10" />
            )}
            {hrv.points
              .slice(0, -1)
              .map((point) =>
                point ? <circle key={point[0]} cx={point[0]} cy={point[1]} r="3" /> : null,
              )}
          </>
        }
      />
    </div>
  );
}
