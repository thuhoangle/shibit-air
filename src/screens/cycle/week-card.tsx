import type { LocalDate } from "tinh-toan";
import { type CycleDay, type Week, FIRST_WEEK, LAST_WEEK } from "#app/derive/cycle-view.ts";
import { FIRST_GUESS_DAYS, phasesOf } from "#app/derive/cycle.ts";
import { NextIcon, PreviousIcon } from "#app/ui/icons.tsx";
import { Marker } from "#app/ui/marker.tsx";
import { useSteady } from "#app/ui/steady.ts";

type Props = {
  readonly week: Week;
  readonly offset: number;
  readonly selected: LocalDate;
  readonly onWeek: (offset: number) => void;
  readonly onDay: (date: LocalDate) => void;
};

const LEGEND = phasesOf(FIRST_GUESS_DAYS);

function dayClass({ phase, isFuture, isMarked }: CycleDay): string {
  const names = ["cycle-day", phase ? `phase-${phase}` : "phase-unknown"];
  if (isFuture) names.push("ahead");
  if (isMarked) names.push("marked");
  return names.join(" ");
}

export function WeekCard({ week, offset, selected, onWeek, onDay }: Props) {
  const hold = useSteady();
  const place = week.days.findIndex(({ date }) => date === selected);
  return (
    <section className="card cycle-week">
      <div className="cycle-week-head">
        <button
          type="button"
          className="icon-button"
          aria-label="Tuần trước"
          disabled={offset === FIRST_WEEK}
          onClick={() => onWeek(offset - 1)}
        >
          <PreviousIcon size={20} weight={2.4} />
        </button>
        <h2 aria-live="polite">{week.title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Tuần sau"
          disabled={offset === LAST_WEEK}
          onClick={() => onWeek(offset + 1)}
        >
          <NextIcon size={20} weight={2.4} />
        </button>
      </div>
      <div className="cycle-days choices">
        <Marker column={place === -1 ? null : place} />
        {week.days.map((day) => (
          <button
            key={day.weekday}
            type="button"
            className={dayClass(day)}
            aria-label={day.label}
            aria-pressed={day.date === selected}
            onClick={({ currentTarget }) => {
              hold(currentTarget.parentElement);
              onDay(day.date);
            }}
          >
            <span className="weekday">{day.weekday}</span>
            <span className="number">{day.number}</span>
          </button>
        ))}
      </div>
      <div className="cycle-legend">
        {LEGEND.map(({ id, name }) => (
          <span key={id}>
            <span className={`legend-dot phase-${id}`} />
            {name}
          </span>
        ))}
      </div>
      <p className="cycle-week-note">
        Vòng đôi là ngày rụng trứng và ngày vào kỳ.
        <br />
        Chỉ là ước tính, đừng dùng để tránh thai.
      </p>
    </section>
  );
}
