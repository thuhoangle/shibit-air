import { useState } from "react";
import type { LocalDate } from "tinh-toan";
import { type CycleView, cycleView, weekOf } from "#app/derive/cycle-view.ts";
import { periodAction } from "#app/derive/cycle.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import { CycleCurve } from "#app/screens/cycle/curve.tsx";
import { AdviceCard, BodyCard } from "#app/screens/cycle/phase-cards.tsx";
import { WeekCard } from "#app/screens/cycle/week-card.tsx";
import type { ScreenProps } from "#app/screens/index.ts";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import { FEELINGS } from "#shared/input.ts";
import { SAMPLE_PERIOD_STARTS } from "#shared/sample.ts";
import "#app/styles/cycle.css";

const NO_START: Sentence = ["Ghi ngày vào kỳ, app sẽ đoán kỳ sau."];

function Hero({ view }: { readonly view: CycleView | null }) {
  if (!view) {
    return (
      <>
        <SentenceView sentence={NO_START} lines={2} />
        <p className="cycle-caption">Chọn ngày trong lịch rồi bấm nút bên dưới.</p>
      </>
    );
  }
  const { curve, curveGap, phase, guess, sentence } = view;
  return (
    <>
      <SentenceView sentence={sentence} lines={2} live />
      {curve && <CycleCurve curve={curve} phase={phase} />}
      <p className="cycle-caption">
        {curve
          ? "Nhiệt độ da của bạn. Rụng trứng là ước tính."
          : (curveGap ?? "Cần một chu kỳ trọn vẹn để vẽ nhiệt độ da.")}
      </p>
      {guess && <p className="cycle-caption">{guess}</p>}
    </>
  );
}

function PeriodButton({ health, actions, date }: ScreenProps & { readonly date: LocalDate }) {
  const { source, periodStarts } = health.snapshot;
  const { today } = health;
  const action = periodAction({ source, periodStarts, today, builtIn: SAMPLE_PERIOD_STARTS }, date);
  if (action.kind === "none") return <output className="cycle-reason">{action.reason}</output>;
  const press = action.kind === "log" ? actions.logPeriod : actions.removePeriod;
  return (
    <button type="button" className={`cycle-button ${action.kind}`} onClick={() => press(date)}>
      {action.label}
    </button>
  );
}

function FeelingsCard({ health, actions }: ScreenProps) {
  const { today, snapshot } = health;
  const chosen = snapshot.feelings.find(({ date }) => date === today)?.names ?? [];
  const toggle = (name: string) =>
    actions.saveFeelings(
      today,
      FEELINGS.filter((other) => (other === name) !== chosen.includes(other)),
    );
  return (
    <Card title="Hôm nay bạn thấy sao?">
      <div className="cycle-feelings">
        {FEELINGS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={chosen.includes(name)}
            onClick={() => toggle(name)}
          >
            {name}
          </button>
        ))}
      </div>
    </Card>
  );
}

export function CycleScreen({ health, actions }: ScreenProps) {
  const [picked, setPicked] = useState<LocalDate | null>(null);
  const [offset, setOffset] = useState(0);
  const selected = picked ?? health.today;
  const view = cycleView(health, selected);
  // One key in both places: the button moves with the cards and keeps the keyboard focus.
  const button = <PeriodButton key="period" health={health} actions={actions} date={selected} />;
  return (
    <Screen
      title="Chu kỳ"
      theme="cycle"
      health={health}
      aside={view?.dateNote}
      hero={<Hero view={view} />}
    >
      <div className="cards cycle-cards">
        <WeekCard
          week={weekOf(health, offset)}
          offset={offset}
          selected={selected}
          onWeek={setOffset}
          onDay={(date) => setPicked(date === health.today ? null : date)}
        />
        {!view && button}
        {view && <AdviceCard view={view} />}
        {view && <BodyCard view={view} />}
        <FeelingsCard health={health} actions={actions} />
        {view && button}
      </div>
    </Screen>
  );
}
