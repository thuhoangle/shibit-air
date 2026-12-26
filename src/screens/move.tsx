import { useState } from "react";
import {
  type ActiveDay,
  type ActiveWeek,
  type WorkoutIcon,
  type WorkoutWeek,
  readActiveWeek,
  readLateWorkouts,
  readWorkoutWeek,
} from "#app/derive/active.ts";
import { type ChartPoint, type StepChart, type StepDay, readSteps } from "#app/derive/move.ts";
import { STEP_GOAL } from "#app/derive/today.ts";
import { type StepWeek, readStepWeek } from "#app/derive/step-week.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { StepWeekView } from "#app/screens/move/step-week.tsx";
import { type Point, smoothPath, smoothPathHeight } from "#app/ui/curve.ts";
import { BikeIcon, MoveIcon, NextIcon, RunIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import { useTween } from "#app/ui/tween.ts";
import { clockOf, wholeNumber } from "#shared/format.ts";
import "#app/styles/move.css";

const WIDTH = 342;
const FLOOR = 156;
const RISE = 136;
const LABEL_ROOM = 56;
/** The goal label and the dot beside it. */
const GOAL_LABEL_ROOM = 72;
const GOAL_LABEL_RISE = 32;
const BIGGEST_DAY = 35;
const COLUMN = 45.4;

const ICONS: Record<WorkoutIcon, typeof RunIcon> = {
  run: RunIcon,
  bike: BikeIcon,
  other: MoveIcon,
};

function StepLabels({ chart, endX }: { readonly chart: StepChart; readonly endX: number }) {
  const until = chart.trail.at(-1)?.minute ?? chart.from;
  return (
    <>
      <text x="0" y="180">
        {clockOf(chart.from)}
      </text>
      {endX > LABEL_ROOM && endX < WIDTH - LABEL_ROOM && (
        <text x={endX} y="180" textAnchor="middle">
          {clockOf(until)}
        </text>
      )}
      <text x="342" y="180" textAnchor="end">
        {chart.to === 1440 ? "24:00" : clockOf(chart.to)}
      </text>
    </>
  );
}

/** Steps at any minute, so the dot can travel along the trail. */
function stepsAt(trail: readonly ChartPoint[], minute: number): number {
  const next = trail.findIndex((point) => point.minute >= minute);
  const after = trail[next] ?? trail.at(-1);
  const before = trail[next - 1] ?? after;
  if (!before || !after) return 0;
  const length = after.minute - before.minute;
  const share = length === 0 ? 1 : (minute - before.minute) / length;
  return before.steps + (after.steps - before.steps) * share;
}

/** Above the goal line at the left, unless the trail runs there. */
function placeGoalLabel(points: readonly Point[], goalY: number) {
  const [endX] = points.at(-1) ?? [0];
  const heightAt = (x: number) => smoothPathHeight(points, Math.min(x, endX));
  const above = goalY - 8;
  if (heightAt(GOAL_LABEL_ROOM) > goalY) return { x: 0, y: above, textAnchor: "start" } as const;
  const rightRoom = WIDTH - GOAL_LABEL_ROOM;
  const isRightFree = endX < rightRoom || heightAt(rightRoom) < goalY - GOAL_LABEL_RISE;
  if (isRightFree) return { x: WIDTH, y: above, textAnchor: "end" } as const;
  return { x: GOAL_LABEL_ROOM + 12, y: goalY + 20, textAnchor: "start" } as const;
}

function StepDrawing({ chart, at }: { readonly chart: StepChart; readonly at: ChartPoint }) {
  const place = ({ minute, steps }: ChartPoint): Point => [
    ((minute - chart.from) / (chart.to - chart.from)) * WIDTH,
    FLOOR - (steps / chart.top) * RISE,
  ];
  const points = chart.trail.map(place);
  const trail = smoothPath(points);
  const [endX] = points.at(-1) ?? [0];
  const minute = useTween(at.minute);
  const [dotX, dotY] = place(
    minute === at.minute ? at : { minute, steps: stepsAt(chart.trail, minute) },
  );
  const [, goalY] = place({ minute: 0, steps: STEP_GOAL });
  const goal = wholeNumber(STEP_GOAL);
  return (
    <svg
      role="img"
      aria-label={`Số bước cộng dồn từ ${clockOf(chart.from)}, so với mọi khi và mục tiêu ${goal}`}
      viewBox="0 0 342 184"
      className="fluid step-chart"
    >
      <path className="step-area" d={`${trail}V${FLOOR}H0Z`} />
      <path className="step-goal" d={`M0 ${goalY.toFixed(1)}H342`} />
      <text {...placeGoalLabel(points, goalY)}>Đủ {goal}</text>
      {chart.usual && <path className="step-usual" d={smoothPath(chart.usual.map(place))} />}
      <path className="step-trail" d={trail} />
      <circle className="step-dot" cx={dotX} cy={dotY} r="8" />
      <StepLabels chart={chart} endX={endX} />
    </svg>
  );
}

function Steps({ chart }: { readonly chart: StepChart }) {
  const [picked, setPicked] = useState<number | null>(null);
  const hour = chart.hours.find((entry) => entry.hour === picked);
  const last = chart.trail.at(-1) ?? { minute: chart.from, steps: 0 };
  const readouts = [{ hour: null, ...chart.summary }, ...chart.hours];
  const share = (100 * 60) / (chart.to - chart.from);
  // The last hour takes the empty space after it, so a tap anywhere finds the nearest hour.
  const columns = [...chart.hours.slice(1).map(() => `${share}%`), "1fr"].join(" ");
  return (
    <>
      <div className="steps">
        <StepDrawing chart={chart} at={hour ? { minute: hour.until, steps: hour.total } : last} />
        <div className="step-hours" style={{ gridTemplateColumns: columns }}>
          {chart.hours.map((entry) => (
            <button
              key={entry.hour}
              type="button"
              aria-label={entry.label}
              aria-pressed={entry.hour === picked}
              onClick={() => setPicked(entry.hour === picked ? null : entry.hour)}
            />
          ))}
        </div>
      </div>
      <div className="step-readout faces" aria-live="polite">
        {readouts.map((readout) => (
          <p key={readout.hour} aria-hidden={readout.hour !== (hour?.hour ?? null)}>
            <span className="step-head">{readout.head}</span>
            {readout.text}
          </p>
        ))}
      </div>
    </>
  );
}

function dotSize(minutes: number | null, most: number): string {
  const size = minutes ? 10 + minutes * Math.min(1, BIGGEST_DAY / most) : 6;
  return `${(100 * size) / COLUMN}%`;
}

function dotKind({ minutes, isToday }: ActiveDay): string {
  if (!minutes) return "none";
  return isToday ? "today" : "some";
}

function ActiveDot({ day, most }: { readonly day: ActiveDay; readonly most: number }) {
  return (
    <li>
      <span className="active-space" aria-hidden="true">
        <span
          className={`active-dot ${dotKind(day)}`}
          style={{ width: dotSize(day.minutes, most) }}
        />
      </span>
      {day.minutes === null ? (
        <span className="active-minutes">
          <span aria-hidden="true">–</span>
          <span className="visually-hidden">chưa có số</span>
        </span>
      ) : (
        <span className="active-minutes">{Math.round(day.minutes)}</span>
      )}
      {day.name}
    </li>
  );
}

function ActiveCard({ week }: { readonly week: ActiveWeek }) {
  const most = Math.max(1, ...week.days.map(({ minutes }) => minutes ?? 0));
  return (
    <Card title={week.title} note={week.note}>
      <ul className="active-week">
        {week.days.map((day) => (
          <ActiveDot key={day.date} day={day} most={most} />
        ))}
      </ul>
    </Card>
  );
}

function WorkoutCard({ week }: { readonly week: WorkoutWeek }) {
  if (week.rows.length === 0) {
    return <Card title={week.title} note="Buổi nào vòng ghi được sẽ hiện ở đây." />;
  }
  return (
    <Card title={week.title} className="workouts">
      <ul>
        {week.rows.map(({ id, name, icon, when, distance, duration }) => {
          const Icon = ICONS[icon];
          return (
            <li key={id}>
              <span className="workout-icon">
                <Icon />
              </span>
              <span className="workout-name">
                <strong>{name}</strong>
                {when}
              </span>
              <span className="workout-amount">
                <strong>{distance ?? duration}</strong>
                {distance && duration}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

type StepsHeroProps = { readonly day: StepDay; readonly week: StepWeek | null };

function StepsHero({ day, week }: StepsHeroProps) {
  return (
    <>
      <SentenceView sentence={day.sentence} />
      {day.chart && <Steps chart={day.chart} />}
      {week && <StepWeekView week={week} />}
      {day.note && <p className="step-note">{day.note}</p>}
    </>
  );
}

export function MoveScreen({ health }: ScreenProps) {
  const day = readSteps(health);
  const week = day.chart ? null : readStepWeek(health);
  const active = readActiveWeek(health);
  const workouts = readWorkoutWeek(health);
  const late = readLateWorkouts(health);
  const isDrawn = day.chart !== null || week !== null;
  return (
    <Screen
      title="Vận động"
      theme="move"
      health={health}
      aside={day.asOf}
      hero={<StepsHero day={day} week={week} />}
    >
      <div className={isDrawn ? "cards move-cards" : "cards move-cards no-chart"}>
        {active && <ActiveCard week={active} />}
        {workouts && <WorkoutCard week={workouts} />}
        {late && (
          <Link to="/xu-huong" className="card card-link">
            <span>
              <span className="card-title">{late.title}</span>
              <span className="card-note">{late.note}</span>
            </span>
            <NextIcon size={18} weight={2.4} />
          </Link>
        )}
      </div>
    </Screen>
  );
}
