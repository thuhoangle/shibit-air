import { type CSSProperties, useState } from "react";
import type { StepBar, StepWeek } from "#app/derive/step-week.ts";

function barKind({ height, isEnough }: StepBar): string {
  if (height === null) return "none";
  return isEnough ? "enough" : "short";
}

export function StepWeekView({ week }: { readonly week: StepWeek }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = week.bars.find(({ date }) => date === picked)?.date ?? null;
  const readouts = [{ date: null, ...week.summary }, ...week.bars];
  return (
    <>
      <fieldset
        className={shown ? "step-week picking" : "step-week"}
        aria-label="Số bước 7 ngày qua"
        style={{ "--goal": week.goal } as CSSProperties}
      >
        {week.bars.map((bar) => (
          <button
            key={bar.date}
            type="button"
            aria-label={bar.head}
            aria-pressed={bar.date === shown}
            onClick={() => setPicked(bar.date === shown ? null : bar.date)}
          >
            <span className="step-column">
              <span
                className={`step-bar ${barKind(bar)}`}
                style={{ height: `${100 * (bar.height ?? 0)}%` }}
              />
            </span>
            {bar.name}
          </button>
        ))}
      </fieldset>
      <div className="step-readout faces" aria-live="polite">
        {readouts.map(({ date, head, text }) => (
          <p key={date} aria-hidden={date !== shown}>
            <span className="step-head">{head}</span>
            {text}
          </p>
        ))}
      </div>
    </>
  );
}
