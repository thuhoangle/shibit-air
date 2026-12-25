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
import { type WorkSlot, type Workday, readSlots, readWorkday } from "#app/derive/work.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { arcPath, arcPoint } from "#app/ui/curve.ts";
import { Link } from "#app/ui/link.tsx";
import { Marker } from "#app/ui/marker.tsx";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import { clockOf, duration } from "#shared/format.ts";
import "#app/styles/work.css";

const SLOT_GAP = 2.4;
const TALLEST_BAR = 80;
const EMPTY_BAR = 6;

type SunArcProps = {
  readonly day: Workday;
  readonly slots: readonly WorkSlot[];
  readonly selected: WorkSlot;
};

function SunArc({ day, slots, selected }: SunArcProps) {
  const { start, end, now } = day;
  const share = (minute: number) => (minute - start) / (end - start);
  const [sunX, sunY] = arcPoint(share(now));
  const isUp = now >= start && now <= end;
  return (
    <svg
      role="img"
      aria-label={`Ngày làm việc từ ${clockOf(start)} đến ${clockOf(end)} theo đường mặt trời, đoạn đậm là họp, đoạn trắng là trống`}
      viewBox="0 0 342 206"
      className="fluid sun-arc"
    >
      <defs>
        <radialGradient id="sun-glow">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path className="day-arc" d={arcPath(0, 1)} />
      {slots.map((slot) => {
        const gap = Math.min(SLOT_GAP, (slot.end - slot.start) / 4);
        return (
          <path
            key={slot.id}
            className={`slot-arc ${slot.kind}${slot === selected ? " selected" : ""}`}
            d={arcPath(share(slot.start + gap), share(slot.end - gap))}
          />
        );
      })}
      {isUp && (
        <>
          <circle cx={sunX} cy={sunY} r="46" fill="url(#sun-glow)" />
          <circle className="sun" cx={sunX} cy={sunY} r="17" />
        </>
      )}
      <text x="25" y="203" textAnchor="middle">
        {clockOf(start)}
      </text>
      <text x="317" y="203" textAnchor="middle">
        {end === 1440 ? "24:00" : clockOf(end)}
      </text>
    </svg>
  );
}

function Today({ day }: { readonly day: Workday }) {
  const [picked, setPicked] = useState<string | null>(null);
  const { slots, firstId } = readSlots(day);
  const selected =
    slots.find(({ id }) => id === picked) ?? slots.find(({ id }) => id === firstId) ?? slots[0];
  if (!selected) return null;
  const columns = Math.min(4, slots.length);
  const place = slots.indexOf(selected);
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
      {slots.length > 1 && (
        <div
          className="slots choices"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {slots.map((slot) => (
            <button
              key={slot.id}
              type="button"
              aria-label={slot.label}
              aria-pressed={slot === selected}
              onClick={() => setPicked(slot.id)}
            >
              {slot.name}
            </button>
          ))}
          <Marker
            column={place % columns}
            row={Math.floor(place / columns)}
            columns={columns}
            labels={slots.map(({ name }) => name)}
          />
        </div>
      )}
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
          {day.sleepNote && <p className="work-note">{day.sleepNote}</p>}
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
