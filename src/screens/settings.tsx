import { connectError, healthRow } from "#app/derive/calendars.ts";
import type { Health } from "#app/derive/health.ts";
import { sleepView } from "#app/derive/settings.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { CalendarsCard } from "#app/screens/settings/calendars-card.tsx";
import { CycleOnTodayCard } from "#app/screens/settings/cycle-card.tsx";
import { SignOut } from "#app/screens/settings/sign-out.tsx";
import { SleepArc } from "#app/screens/settings/sleep-arc.tsx";
import { SleepSteppers } from "#app/screens/settings/steppers.tsx";
import { CalendarIcon, NextIcon, PulseIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { Card, Screen } from "#app/ui/screen.tsx";
import { useSearch } from "#app/ui/router.ts";
import { SentenceView } from "#app/ui/sentence.tsx";
import "#app/styles/settings.css";

function Hero({ health, actions }: ScreenProps) {
  const error = connectError(useSearch().get("loi"));
  const view = sleepView(health);
  return (
    <>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <SentenceView sentence={view.sentence} lines={4} live />
      <SleepArc health={health} actions={actions} view={view} />
      <SleepSteppers health={health} actions={actions} view={view} />
      <p className="sleep-remark">{view.remark}</p>
    </>
  );
}

function DataCard({ health }: { readonly health: Health }) {
  const { title, state, connect } = healthRow(health);
  return (
    <Card title={title} className="settings-data">
      <div className="data-row first">
        <span className="data-icon">
          <PulseIcon size={21} />
        </span>
        <span>
          <span className="settings-name">Google Health</span>
          <span className="settings-state">{state}</span>
        </span>
        {connect && (
          <a className="button" href={connect.href} aria-label={`${connect.label} Google Health`}>
            {connect.label}
          </a>
        )}
      </div>
      {health.snapshot.calendars.length > 0 && (
        <div className="data-row">
          <span className="data-icon">
            <CalendarIcon size={21} />
          </span>
          <span>
            <span className="settings-name">Google Calendar</span>
            <span className="settings-state">Giờ trong những lịch bạn chọn</span>
          </span>
        </div>
      )}
    </Card>
  );
}

export function SettingsScreen({ health, actions }: ScreenProps) {
  return (
    <Screen
      title="Cài đặt"
      theme="settings"
      health={health}
      before={<img className="settings-logo" src="/icon.svg" alt="" width="34" height="34" />}
      hero={<Hero health={health} actions={actions} />}
    >
      <div className="cards settings-cards">
        <CycleOnTodayCard health={health} actions={actions} />
        <Link to="/canh-bao" className="card card-link">
          <span>
            <span className="card-title">Cảnh báo</span>
            <span className="settings-alerts">Giờ ngủ và cơ thể khác thường</span>
          </span>
          <NextIcon size={18} weight={2.4} />
        </Link>
        <CalendarsCard health={health} actions={actions} />
        <DataCard health={health} />
        {health.snapshot.source === "real" && <SignOut />}
      </div>
    </Screen>
  );
}
