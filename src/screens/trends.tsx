import { useState } from "react";
import type { LocalDate } from "tinh-toan";
import {
  type LateNightsCard,
  TREND_TABS,
  type TrendChart,
  readCycleNote,
  readLateNights,
  readTrend,
  toTrendMetric,
  trendSearch,
} from "#app/derive/trends.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { TrendChartView } from "#app/screens/trends/trend-chart.tsx";
import "#app/styles/trends.css";
import { NextIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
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
  readonly chart: TrendChart;
  /** The band of every tab, so the tallest legend sets the height. */
  readonly bandTexts: readonly string[];
};

function ChartSection({ chart, bandTexts }: SectionProps) {
  const [chosen, setChosen] = useState<LocalDate | null>(null);
  const night = chart.nights.find(({ date }) => date === chosen);
  const longest = chart.nights.reduce(
    (long, { label }) => (label.length > long.length ? label : long),
    chart.headline,
  );
  return (
    <>
      <TrendChartView chart={chart} picked={night?.date ?? null} onPick={setChosen} />
      <div className="trend-reading">
        <div className="trend-headline">
          <p>{night?.label ?? chart.headline}</p>
          <p className="sizer" aria-hidden="true">
            {longest}
          </p>
        </div>
        {chart.band && (
          <p className="trend-legends">
            <Legend bandText={chart.band.text} />
            {bandTexts.map((text) => (
              <span key={text} className="sizer" aria-hidden="true">
                <Legend bandText={text} />
              </span>
            ))}
          </p>
        )}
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
  const { sentence, chart } =
    views.find((view) => view.metric === metric) ?? readTrend(health, metric);
  const bandTexts = views.flatMap((view) => view.chart?.band?.text ?? []);
  const lateNights = readLateNights(health);
  const cycleNote = readCycleNote(health);
  return (
    <Screen
      title="Xu hướng"
      theme={metric}
      health={health}
      aside="14 đêm"
      hero={
        <>
          <div className="trend-sentence">
            <SentenceView sentence={sentence} lines={4} live />
            {views.map((view) => (
              <div key={view.metric} className="sizer" aria-hidden="true">
                <SentenceView sentence={view.sentence} />
              </div>
            ))}
          </div>
          <fieldset className="trend-tabs" aria-label="Chỉ số">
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
          </fieldset>
          {chart && <ChartSection chart={chart} bandTexts={bandTexts} />}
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
