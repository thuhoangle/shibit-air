import { useEffect, useRef, useState } from "react";
import { type CalendarRow, calendarsView } from "#app/derive/calendars.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import type { Actions } from "#app/store.ts";
import { Card } from "#app/ui/screen.tsx";
import { useSteady } from "#app/ui/steady.ts";
import { SwitchMark } from "#app/ui/switch.tsx";

type RowProps = { readonly row: CalendarRow; readonly actions: Actions };

type ConfirmProps = {
  readonly name: string;
  readonly onKeep: () => void;
  readonly onDisconnect: () => void;
};

function ConfirmDisconnect({ name, onKeep, onDisconnect }: ConfirmProps) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  return (
    <fieldset className="calendar-confirm" aria-label={`Ngắt ${name}?`}>
      <p>
        <span className="settings-name">Ngắt {name.toLowerCase()}?</span>
        <span className="settings-state">
          App xóa giờ bận đã lưu của lịch này. Lịch trong Google giữ nguyên.
        </span>
      </p>
      <div>
        <button type="button" className="button disconnect" onClick={onDisconnect}>
          Ngắt lịch
        </button>
        <button type="button" className="button" ref={keep} onClick={onKeep}>
          Giữ lại
        </button>
      </div>
    </fieldset>
  );
}

function CalendarItem({ row, actions }: RowProps) {
  const { id, name, state, isOn, isBlocked, reconnect, canDisconnect } = row;
  const [step, setStep] = useState<"idle" | "asking" | "kept">("idle");
  const ask = useRef<HTMLButtonElement>(null);
  const hold = useSteady();
  useEffect(() => {
    if (step === "kept") ask.current?.focus();
  }, [step]);
  if (step === "asking") {
    return (
      <ConfirmDisconnect
        name={name}
        onKeep={() => setStep("kept")}
        onDisconnect={() => actions.disconnectCalendar(id)}
      />
    );
  }
  return (
    <div className="calendar-row">
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-disabled={isBlocked}
        className={isBlocked ? "calendar-switch blocked" : "calendar-switch"}
        onClick={({ currentTarget }) => {
          if (isBlocked) return;
          hold(currentTarget.parentElement);
          actions.switchCalendar(id, !isOn);
        }}
      >
        <span>
          <span className="settings-name">{name}</span>
          <span className="settings-state">{state}</span>
        </span>
        <SwitchMark on={isOn} />
      </button>
      {(reconnect || canDisconnect) && (
        <div className="calendar-actions">
          {reconnect && (
            <a className="button" href={reconnect.href} aria-label={`${reconnect.label}, ${name}`}>
              {reconnect.label}
            </a>
          )}
          {canDisconnect && (
            <button
              type="button"
              className="calendar-ask"
              ref={ask}
              aria-label={`Ngắt ${name}`}
              onClick={() => setStep("asking")}
            >
              Ngắt lịch này
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function CalendarsCard({ health, actions }: ScreenProps) {
  const { rows, summary, connect } = calendarsView(health);
  return (
    <Card
      title="Lịch"
      note="App hiện tên việc hôm nay cho bạn xem, không lưu lại. App chỉ lưu giờ bận bắt đầu và kết thúc."
      className="settings-calendars"
    >
      {rows.map((row) => (
        <CalendarItem key={row.id} row={row} actions={actions} />
      ))}
      <p className="calendar-summary" aria-live="polite">
        {summary}
      </p>
      {connect.length > 0 && (
        <div className="calendar-connect">
          {connect.map(({ label, href }) => (
            <a key={href} className="button" href={href}>
              {label}
            </a>
          ))}
        </div>
      )}
    </Card>
  );
}
