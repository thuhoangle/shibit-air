import { useState } from "react";
import {
  type DaysAhead,
  type MeetingSleep,
  type MeetingWeek,
  readDaysAhead,
  readHardTaskHint,
  readMeetingSleep,
  readMeetingWeek,
} from "#app/derive/work-week.ts";
import { type Workday, readSlots, readWorkday } from "#app/derive/work.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { SlotRow } from "#app/screens/work/slot-row.tsx";
import { SlotWords } from "#app/screens/work/slot-words.tsx";
import { SunArc } from "#app/screens/work/sun-arc.tsx";
import { Link } from "#app/ui/link.tsx";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import { duration } from "#shared/format.ts";
import "#app/styles/work.css";

const TALLEST_BAR = 80;
const EMPTY_BAR = 6;

function Today({ day }: { readonly day: Workday }) {
  const [picked, setPicked] = useState<string | null>(null);
  const { slots, firstId } = readSlots(day);
  const selected =
    slots.find(({ id }) => id === picked) ?? slots.find(({ id }) => id === firstId) ?? slots[0];
  if (!selected) return null;
  const hasWords = day.events.length > 0 || day.sleepNote !== null;
  return (
    <>
      <div className="sun-day">
        <SunArc day={day} slots={slots} selected={selected} />
        <div className="slot-readout faces" aria-live="polite">
          {slots.map((slot) => (
            <div key={slot.id} aria-hidden={slot !== selected}>
              <span className="slot-length">{slot.length}</span>
              {slot.detail}
            </div>
          ))}
        </div>
      </div>
      {slots.length > 1 && <SlotRow slots={slots} selected={selected} onPick={setPicked} />}
      {hasWords && <SlotWords slots={slots} selected={selected} sleepNote={day.sleepNote} />}
    </>
  );
}

function DaysCard({ ahead }: { readonly ahead: DaysAhead }) {
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = ahead.days.some(({ date }) => date === picked) ? picked : ahead.firstDate;
  return (
    <section className="card">
      <div className="day-words faces" aria-live="polite">
        {ahead.days.map(({ date, title, text }) => (
          <div key={date} aria-hidden={date !== chosen}>
            <h2>{title}</h2>
            <p className="card-note">{text}</p>
          </div>
        ))}
      </div>
      <div className="days">
        {ahead.days.map(({ date, short, amount, label, share }) => (
          <button
            key={date}
            type="button"
            aria-label={label}
            aria-pressed={date === chosen}
            onClick={() => setPicked(date)}
          >
            <span>{amount}</span>
            <span
              className={share > 0 ? "day-bar" : "day-bar empty"}
              style={{ height: Math.max(EMPTY_BAR, Math.round(share * TALLEST_BAR)) }}
            />
            <span>{short}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

function WeekCard({ week }: { readonly week: MeetingWeek }) {
  const { title, minutes, fill, usual } = week;
  if (!usual) {
    return <Card title={title} note="Cần đủ bốn tuần trước đó để biết mức quen của bạn." />;
  }
  return (
    <Card title={title}>
      <div className="week-bar" aria-hidden="true">
        <span className="week-fill" style={{ width: percent(fill) }} />
        <span className="week-usual" style={{ left: percent(usual.at) }} />
      </div>
      <div className="week-words">
        <span>Thường {usual.minutes}</span>
        <strong>Tuần này {minutes}</strong>
      </div>
    </Card>
  );
}

function SleepCard({ sleep }: { readonly sleep: MeetingSleep }) {
  const rows = [
    { name: "Họp nhiều", kind: "heavy", ...sleep.heavy },
    { name: "Ngày khác", kind: "other", ...sleep.other },
  ];
  return (
    <Card title={sleep.title} note={sleep.note}>
      <div className="sleep-rows">
        {rows.map(({ name, kind, time, share }) => (
          <div key={kind} className="sleep-row">
            <span className="sleep-name">{name}</span>
            <span className="sleep-track">
              <span className={`sleep-bar ${kind}`} style={{ width: percent(share) }} />
            </span>
            <strong>{time}</strong>
          </div>
        ))}
      </div>
    </Card>
  );
}

function WorkCards({ health }: Pick<ScreenProps, "health">) {
  const hint = readHardTaskHint(health);
  const ahead = readDaysAhead(health);
  const week = readMeetingWeek(health);
  const sleep = readMeetingSleep(health);
  return (
    <div className="cards work-cards">
      {hint && (
        <Card title={hint.title} note={hint.text}>
          <p className="hint-limit">App chỉ gợi ý, không sửa lịch của bạn.</p>
        </Card>
      )}
      {ahead && <DaysCard ahead={ahead} />}
      {week && <WeekCard week={week} />}
      {sleep && <SleepCard sleep={sleep} />}
    </div>
  );
}

const settingsLabel = ({ state }: Workday): string =>
  state === "unreadable" ? "Mở Cài đặt" : "Chọn lịch trong Cài đặt";

export function WorkScreen({ health }: ScreenProps) {
  const day = readWorkday(health);
  const total = day.meetingMinutes > 0 ? `Họp ${duration(day.meetingMinutes)}` : null;
  return (
    <Screen
      title="Công việc"
      theme="work"
      health={health}
      aside={total}
      hero={
        <>
          <SentenceView sentence={day.sentence} />
          {day.isKnown ? (
            <Today day={day} />
          ) : (
            <Link to="/cai-dat" className="settings-link">
              {settingsLabel(day)}
            </Link>
          )}
          {day.problems.map((problem) => (
            <Link key={problem} to="/cai-dat" className="notice work-notice">
              {problem}
            </Link>
          ))}
        </>
      }
    >
      {day.isKnown && <WorkCards health={health} />}
    </Screen>
  );
}
