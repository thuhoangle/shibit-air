import type { HeartCard, HeartChart } from "#app/derive/sleep-heart.ts";
import type { Point } from "#app/ui/curve.ts";
import { Card } from "#app/ui/screen.tsx";

const pointList = (points: readonly Point[]): string =>
  points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

type ChartProps = { readonly chart: HeartChart; readonly lowestAt: string };

function Chart({ chart, lowestAt }: ChartProps) {
  const [x, y] = chart.lowest;
  const anchor = x < 20 ? "start" : "middle";
  return (
    <svg className="fluid heart-chart" role="img" aria-label={chart.label} viewBox="0 0 318 96">
      {chart.bands.map((band) => (
        <polygon key={band[0]?.[0]} points={pointList(band)} />
      ))}
      {chart.curves.map((curve) => (
        <polyline key={curve[0]?.[0]} points={pointList(curve)} />
      ))}
      <circle cx={x} cy={y} r="6" />
      {chart.start && (
        <text x="0" y="94">
          {chart.start}
        </text>
      )}
      <text className="lowest" x={x} y="94" textAnchor={x > 298 ? "end" : anchor}>
        {lowestAt}
      </text>
      {chart.end && (
        <text x="318" y="94" textAnchor="end">
          {chart.end}
        </text>
      )}
    </svg>
  );
}

export function HeartBlock({ card }: { readonly card: HeartCard }) {
  const { title, note, lowestAt, chart } = card;
  return (
    <Card title={title} note={note}>
      {chart && <Chart chart={chart} lowestAt={lowestAt} />}
      {chart && chart.bands.length > 0 && (
        <p className="heart-legend">
          <span />
          Vùng quen của bạn
        </p>
      )}
    </Card>
  );
}
