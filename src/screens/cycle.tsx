import { useState } from "react";
import type { LocalDate } from "tinh-toan";
import { type LateCycle, readLateCycle } from "#app/derive/cycle-late.ts";
import { type CycleRange, readCycleRange } from "#app/derive/cycle-range.ts";
import { type CycleView, cycleView, logWeekOf, weekOf } from "#app/derive/cycle-view.ts";
import { periodAction, readCycle } from "#app/derive/cycle.ts";
import type { Health } from "#app/derive/health.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import { CycleCurve } from "#app/screens/cycle/curve.tsx";
import { LateCurve } from "#app/screens/cycle/late-curve.tsx";
import { LogCard } from "#app/screens/cycle/log-card.tsx";
import { AdviceCard, BodyCard } from "#app/screens/cycle/phase-cards.tsx";
import { CycleRangeStrip } from "#app/screens/cycle/range-strip.tsx";
import { WeekCard } from "#app/screens/cycle/week-card.tsx";
import type { ScreenProps } from "#app/screens/index.ts";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import { shortDate } from "#shared/format.ts";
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

function LateHero({ late }: { readonly late: LateCycle }) {
  return (
    <>
      <SentenceView sentence={late.sentence} live />
      <LateCurve late={late} />
      <p className="cycle-caption">
        {late.curve ? "Đường cong là nhiệt độ da của bạn." : "Kỳ này chưa đủ số để vẽ nhiệt độ da."}
      </p>
    </>
  );
}

function RangeHero({ range }: { readonly range: CycleRange }) {
  return (
    <>
      <SentenceView sentence={range.sentence} live />
      <CycleRangeStrip strip={range.strip} />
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

type WeekProps = {
  readonly health: Health;
  readonly selected: LocalDate;
  readonly onDay: (date: LocalDate) => void;
};

function LogWeekCard({ health, selected, onDay }: WeekProps) {
  const [offset, setOffset] = useState(0);
  const week = logWeekOf(health, offset);
  return (
    <LogCard week={week} offset={offset} selected={selected} onWeek={setOffset} onDay={onDay} />
  );
}

type Reading = {
  readonly late?: LateCycle;
  readonly range?: CycleRange;
  readonly view?: CycleView | null;
};

/** What the screen can say: a late period, a range of days, or one estimated day. */
function readView(health: Health, selected: LocalDate): Reading {
  const cycle = readCycle(health);
  const late = readLateCycle(health, cycle);
  if (late) return { late };
  const range = readCycleRange(cycle);
  return range ? { range } : { view: cycleView(health, selected) };
}

function HeroFor({ late, range, view }: Reading) {
  if (late) return <LateHero late={late} />;
  return range ? <RangeHero range={range} /> : <Hero view={view ?? null} />;
}

function AdviceFor({ health, reading }: { readonly health: Health; readonly reading: Reading }) {
  const { late, range, view } = reading;
  if (late) return <Card {...late.wait} />;
  if (range?.adviceOff) return <Card {...range.adviceOff} />;
  const shown = range ? cycleView(health, health.today) : view;
  if (!shown) return null;
  return (
    <>
      <AdviceCard view={shown} />
      {view && <BodyCard view={view} />}
    </>
  );
}

function PhaseWeekCard({ health, selected, onDay }: WeekProps) {
  const [offset, setOffset] = useState(0);
  const week = weekOf(health, offset);
  return (
    <WeekCard week={week} offset={offset} selected={selected} onWeek={setOffset} onDay={onDay} />
  );
}

export function CycleScreen({ health, actions }: ScreenProps) {
  const [picked, setPicked] = useState<LocalDate | null>(null);
  const selected = picked ?? health.today;
  const pick = (date: LocalDate) => setPicked(date === health.today ? null : date);
  const reading = readView(health, selected);
  const { range, view } = reading;
  const isCertain = "view" in reading;
  const Week = isCertain ? PhaseWeekCard : LogWeekCard;
  // One key in every place: the button moves with the cards and keeps the keyboard focus.
  const button = <PeriodButton key="period" health={health} actions={actions} date={selected} />;
  return (
    <Screen
      title="Chu kỳ"
      theme="cycle"
      health={health}
      aside={isCertain ? view?.dateNote : `Hôm nay, ${shortDate(health.today)}`}
      hero={<HeroFor {...reading} />}
    >
      <div className="cards cycle-cards">
        {range && <Card {...range.why} />}
        <Week health={health} selected={selected} onDay={pick} />
        {!view && button}
        <AdviceFor health={health} reading={reading} />
        <FeelingsCard health={health} actions={actions} />
        {view && button}
      </div>
    </Screen>
  );
}
