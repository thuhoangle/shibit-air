import { type KeyboardEvent, type MouseEvent, type PointerEvent, useRef, useState } from "react";
import type { LocalDate } from "tinh-toan";
import type { Rhythm, RhythmNight } from "#app/derive/sleep-rhythm.ts";
import { Card } from "#app/ui/screen.tsx";

const DRAG_STARTS_AT = 6;

/** Where an arrow key leads among the nights that exist, or null for any other key. */
function stepTo(key: string, index: number, last: number): number | null {
  if (key === "ArrowRight") return Math.min(last, index + 1);
  if (key === "ArrowLeft") return Math.max(0, index - 1);
  if (key === "Home") return 0;
  return key === "End" ? last : null;
}

function useNearestNight(onPick: (date: LocalDate) => void) {
  const pressedAt = useRef<number | null>(null);
  const isDragged = useRef(false);
  const pickNearest = (strip: HTMLElement, clientX: number) => {
    const middleOf = (button: Element) => {
      const { left, width } = button.getBoundingClientRect();
      return Math.abs(left + width / 2 - clientX);
    };
    const [nearest] = [...strip.querySelectorAll<HTMLElement>("[data-date]")].toSorted(
      (a, b) => middleOf(a) - middleOf(b),
    );
    if (nearest?.dataset["date"]) onPick(nearest.dataset["date"]);
  };
  const release = () => {
    pressedAt.current = null;
  };
  return {
    isDragged,
    handlers: {
      onPointerDown: ({ clientX }: PointerEvent) => {
        pressedAt.current = clientX;
        isDragged.current = false;
      },
      onPointerMove: ({ clientX, currentTarget }: PointerEvent<HTMLElement>) => {
        if (pressedAt.current === null) return;
        if (Math.abs(clientX - pressedAt.current) > DRAG_STARTS_AT) isDragged.current = true;
        if (isDragged.current) pickNearest(currentTarget, clientX);
      },
      onPointerUp: ({ clientX, currentTarget }: PointerEvent<HTMLElement>) => {
        if (pressedAt.current !== null) pickNearest(currentTarget, clientX);
        release();
      },
      onPointerCancel: release,
      onPointerLeave: release,
    },
  };
}

type StripProps = {
  readonly rhythm: Rhythm;
  readonly picked: RhythmNight;
  readonly onPick: (date: LocalDate) => void;
};

function NightStrip({ rhythm, picked, onPick }: StripProps) {
  const strip = useRef<HTMLFieldSetElement>(null);
  const { isDragged, handlers } = useNearestNight(onPick);
  const first = rhythm.nights.findIndex((night) => night !== null);
  const dates = rhythm.nights.flatMap((night) => (night ? [night.date] : []));
  const move = (event: KeyboardEvent) => {
    const next = stepTo(event.key, dates.indexOf(picked.date), dates.length - 1);
    const date = next === null ? undefined : dates[next];
    if (date === undefined) return;
    event.preventDefault();
    onPick(date);
    strip.current?.querySelector<HTMLElement>(`[data-date="${date}"]`)?.focus();
  };
  const click = (event: MouseEvent, date: LocalDate) => {
    const isPointer = event.detail > 0;
    if (!isPointer || !isDragged.current) onPick(date);
  };
  return (
    <fieldset ref={strip} className="night-strip" aria-label="14 đêm gần đây" {...handlers}>
      {rhythm.nights.map((night, index) =>
        night ? (
          <button
            key={night.date}
            type="button"
            data-date={night.date}
            aria-label={night.label}
            aria-pressed={night === picked}
            tabIndex={night === picked ? 0 : -1}
            onClick={(event) => click(event, night.date)}
            onKeyDown={move}
          >
            <span style={{ height: night.height, marginTop: night.top }} />
          </button>
        ) : (
          // oxlint-disable-next-line react/no-array-index-key -- an empty slot is its place
          <span key={index} className={index > first ? "no-night" : undefined} />
        ),
      )}
    </fieldset>
  );
}

export function RhythmBlock({ rhythm }: { readonly rhythm: Rhythm }) {
  const [wanted, setWanted] = useState<LocalDate | null>(null);
  const find = (date: LocalDate | null) => rhythm.nights.find((night) => night?.date === date);
  const picked = find(wanted) ?? find(rhythm.newest);
  if (!picked) return null;
  return (
    <Card
      className="rhythm"
      title={<span aria-live="polite">{picked.title}</span>}
      note={`${picked.text} Chạm một đêm để xem.`}
    >
      <div className="rhythm-stages">
        {picked.stages.map(({ name, time, usual }) => (
          <span key={name}>
            <span>{name}</span>
            <strong>{time}</strong>
            {usual && <span className="usual">{usual}</span>}
          </span>
        ))}
      </div>
      <p className="rhythm-estimate">Vòng đo chỉ ước tính giai đoạn và chặng ngủ.</p>
      <div className="rhythm-chart">
        {rhythm.lines.map(({ top, time }) => (
          <span key={time} className="usual-line" style={{ top }} />
        ))}
        <NightStrip rhythm={rhythm} picked={picked} onPick={setWanted} />
        {rhythm.lines.map(({ top, time }) => (
          <span key={time} className="usual-time" style={{ top }}>
            {time}
          </span>
        ))}
      </div>
    </Card>
  );
}
