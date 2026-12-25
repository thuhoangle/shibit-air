import { useEffect, useRef } from "react";
import { type Alert, readAlertsView } from "#app/derive/alerts.ts";
import { readDataFreshness } from "#app/derive/data-freshness.ts";
import { PhoneCard } from "#app/screens/alerts/phone-card.tsx";
import type { ScreenProps } from "#app/screens/index.ts";
import "#app/styles/alerts.css";
import { CloseIcon, NextIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import { useGlide } from "#app/ui/steady.ts";

type ListProps = Pick<ScreenProps, "actions"> & {
  readonly alerts: readonly Alert[];
  readonly dismissedDates: readonly string[];
};

function AlertList({ alerts, dismissedDates, actions }: ListProps) {
  const list = useRef<HTMLDivElement>(null);
  const focusNext = useRef<number | null>(null);
  const glide = useGlide();
  const glideRest = () =>
    glide([
      ...(list.current?.children ?? []),
      ...(list.current?.closest(".screen")?.querySelectorAll(":scope > .cards") ?? []),
    ]);

  useEffect(() => {
    if (focusNext.current === null) return;
    const buttons = list.current?.querySelectorAll("button") ?? [];
    buttons[Math.min(focusNext.current, buttons.length - 1)]?.focus();
    focusNext.current = null;
  });

  const dismiss = ({ date, rule }: Alert, index: number) => {
    focusNext.current = index;
    glideRest();
    actions.dismissAlert(date, rule);
  };
  const restore = () => {
    focusNext.current = 0;
    glideRest();
    for (const date of dismissedDates) actions.restoreAlerts(date);
  };
  return (
    <div className="alert-list" ref={list}>
      {alerts.map((alert, index) => (
        <article key={alert.rule} className="alert">
          <h2>{alert.title}</h2>
          <p className="alert-why">{alert.why}</p>
          <div className="alert-act">
            <span>{alert.act}</span>
            <button
              type="button"
              aria-label={`Đã hiểu: ${alert.title}`}
              onClick={() => dismiss(alert, index)}
            >
              Đã hiểu
            </button>
          </div>
        </article>
      ))}
      {alerts.length === 0 && dismissedDates.length > 0 && (
        <button type="button" className="restore" onClick={restore}>
          Xem lại
        </button>
      )}
    </div>
  );
}

function DataCard({ health }: Pick<ScreenProps, "health">) {
  const { title, note, needsSettings } = readDataFreshness(health);
  if (!needsSettings) return <Card title={title} note={note} />;
  return (
    <Link to="/cai-dat" className="card card-link">
      <span>
        <span className="card-title">{title}</span>
        <span className="card-note">{note}</span>
      </span>
      <NextIcon size={18} weight={2.4} />
    </Link>
  );
}

export function AlertsScreen({ health, actions }: ScreenProps) {
  const { sentence, alerts, gaps, dismissedDates } = readAlertsView(health);
  return (
    <Screen
      title="Cảnh báo"
      theme="alerts"
      health={health}
      aside={
        <Link to="/" className="icon-button" aria-label="Về Hôm nay">
          <CloseIcon size={22} weight={2.4} />
        </Link>
      }
      hero={
        <>
          <SentenceView sentence={sentence} lines={2} live />
          {gaps.map((gap) => (
            <p key={gap} className="alert-gap">
              {gap}
            </p>
          ))}
          <AlertList alerts={alerts} dismissedDates={dismissedDates} actions={actions} />
        </>
      }
    >
      <div className="cards alert-cards">
        <PhoneCard />
        <DataCard health={health} />
      </div>
    </Screen>
  );
}
