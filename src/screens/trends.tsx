import { useState } from "react";
import type { LocalDate } from "tinh-toan";
import {
  type LateNightsCard,
  TREND_METRICS,
  TREND_TABS,
  readCycleNote,
  readLateNights,
  readTrend,
  toTrendMetric,
  trendSearch,
} from "#app/derive/trends.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { type ChartView, TrendChartView } from "#app/screens/trends/trend-chart.tsx";
import "#app/styles/trends.css";
import { NextIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { Marker } from "#app/ui/marker.tsx";
import { replaceSearch, useSearch } from "#app/ui/router.ts";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";

function Legend({ bandText }: { readonly bandText: string }) {
  return (
    <span className="trend-legend">
      <span>
        <span className="band-key" />
        Hiện quen {bandText}
      </span>
      <span>
        <span className="outside-key" />
        Lệch
      </span>
    </span>
  );
}

type SectionProps = {
  readonly current: ChartView;
  readonly views: readonly ChartView[];
};

function ChartSection({ current, views }: SectionProps) {
  const [chosen, setChosen] = useState<LocalDate | null>(null);
  const nightOf = ({ chart }: ChartView) => chart.nights.find(({ date }) => date === chosen);
  const longest = views
    .flatMap(({ chart }) => [chart.headline, ...chart.nights.map(({ label }) => label)])
    .reduce((long, text) => (text.length > long.length ? text : long), "");
  return (
    <>
      <TrendChartView view={current} picked={nightOf(current)?.date ?? null} onPick={setChosen} />
      <div className="trend-reading">
        <div className="trend-headline faces">
          {views.map((view) => (
            <p key={view.metric} data-theme={view.metric} aria-hidden={view !== current}>
              {nightOf(view)?.label ?? view.chart.headline}
            </p>
          ))}
          <p aria-hidden="true">{longest}</p>
        </div>
        <div className="faces">
          {views.map(
            ({ metric, chart }) =>
              chart.band && (
                <p key={metric} data-theme={metric} aria-hidden={metric !== current.metric}>
                  <Legend bandText={chart.band.text} />
                </p>
              ),
          )}
        </div>
      </div>
    </>
  );
}

function LateNights({ title, note, late, rest, isShorter }: LateNightsCard) {
  return (
    <Card title={title} note={note} className="late-nights">
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Chỉ số</span>
            </th>
            <th scope="col">Tập muộn</th>
            <th scope="col">Đêm khác</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Giờ ngủ</th>
            <td className={isShorter ? "shorter" : undefined}>{late}</td>
            <td>{rest}</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}

export function TrendsScreen({ health }: ScreenProps) {
  const metric = toTrendMetric(useSearch());
  const views = TREND_TABS.map((tab) => ({ ...tab, ...readTrend(health, tab.metric) }));
  const charts = views.flatMap(({ metric: id, chart }) => (chart ? [{ metric: id, chart }] : []));
  const current = charts.find((view) => view.metric === metric);
  const lateNights = readLateNights(health);
  const cycleNote = readCycleNote(health);
  return (
    <Screen
      title="Xu hướng"
      theme={metric}
      skies={TREND_METRICS}
      health={health}
      aside="14 đêm"
      hero={
        <>
          <div className="faces" aria-live="polite">
            {views.map((view) => (
              <div key={view.metric} data-theme={view.metric} aria-hidden={view.metric !== metric}>
                <SentenceView sentence={view.sentence} lines={4} />
              </div>
            ))}
          </div>
          <fieldset className="trend-tabs" aria-label="Chỉ số">
            <div className="choices">
              {TREND_TABS.map((tab) => (
                <button
                  key={tab.metric}
                  type="button"
                  aria-pressed={tab.metric === metric}
                  onClick={() => replaceSearch(trendSearch(tab.metric))}
                >
                  {tab.name}
                </button>
              ))}
              <Marker
                column={TREND_METRICS.indexOf(metric)}
                labels={TREND_TABS.map(({ name }) => name)}
              />
            </div>
          </fieldset>
          {current && <ChartSection current={current} views={charts} />}
        </>
      }
    >
      <div className="cards trend-cards">
        {lateNights && <LateNights {...lateNights} />}
        {cycleNote && (
          <Link to="/chu-ky" className="card card-link">
            <span>
              <span className="card-title">Tim nghỉ khác theo chu kỳ</span>
              <span className="card-note">{cycleNote}</span>
            </span>
            <NextIcon size={18} weight={2.4} />
          </Link>
        )}
      </div>
    </Screen>
  );
}
