import type { LocalDate } from "tinh-toan";
import { type LogWeek, FIRST_WEEK } from "#app/derive/cycle-view.ts";
import { NextIcon, PreviousIcon } from "#app/ui/icons.tsx";

type Props = {
  readonly week: LogWeek;
  readonly offset: number;
  readonly selected: LocalDate;
  readonly onWeek: (offset: number) => void;
  readonly onDay: (date: LocalDate) => void;
};

/** Picks the day a period started, without naming phases that are not known. */
export function LogCard({ week, offset, selected, onWeek, onDay }: Props) {
  return (
    <section className="card cycle-log">
      <div className="cycle-log-head">
        <h2>Kỳ đã bắt đầu?</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Tuần trước"
          disabled={offset === FIRST_WEEK}
          onClick={() => onWeek(offset - 1)}
        >
          <PreviousIcon size={20} weight={2.4} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Tuần sau"
          disabled={offset === 0}
          onClick={() => onWeek(offset + 1)}
        >
          <NextIcon size={20} weight={2.4} />
        </button>
      </div>
      <p className="card-note">Chọn đúng ngày rồi bấm nút bên dưới.</p>
      <div className="cycle-days">
        {week.map(({ date, weekday, number, label, isFuture }) => (
          <button
            key={date}
            type="button"
            className="cycle-log-day"
            aria-label={label}
            aria-pressed={date === selected}
            disabled={isFuture}
            onClick={() => onDay(date)}
          >
            <span className="weekday">{weekday}</span>
            <span className="number">{number}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
