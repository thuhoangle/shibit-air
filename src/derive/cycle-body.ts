import type { DailyValue, LocalDate } from "tinh-toan";
import { localMinuteOfDay } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import {
  type FinishedCycle,
  type Phase,
  type PhaseId,
  daysBetween,
  finishedCycles,
  pastStarts,
  phasesOf,
} from "#app/derive/cycle.ts";
import { type Health, average, median } from "#app/derive/health.ts";
import { clockOf, oneDecimal, duration, wholeNumber } from "#shared/format.ts";

const CURVE_MINIMUM_VALUES = 20;
const COMPARE_MINIMUM_CYCLES = 2;
const PHASE_MINIMUM_VALUES = 2;
const REST_MINIMUM_VALUES = 5;
const NOTICEABLE = { sleep: 10, heart: 1, temperature: 0.1, steps: 500 } as const;

type BodyMeasure = keyof typeof NOTICEABLE;
type ValueOn = ReadonlyMap<LocalDate, number>;

export type BodyRow = { readonly name: string; readonly value: string };

const byDate = (values: readonly DailyValue[]): ValueOn =>
  new Map(values.map(({ date, value }) => [date, value]));

function measureValues(health: Health, measure: BodyMeasure): ValueOn {
  const { daily, steps } = health.snapshot;
  if (measure === "steps") return byDate(steps);
  if (measure === "heart") return byDate(daily.restingHeartRate);
  if (measure === "temperature") return byDate(daily.sleepTemperature);
  return new Map(
    health.nights.flatMap(({ date, minutesAsleep, provisional }) =>
      minutesAsleep === null || provisional ? [] : [[date, minutesAsleep] as const],
    ),
  );
}

function valuesBetween(values: ValueOn, start: LocalDate, first: number, last: number): number[] {
  const found: number[] = [];
  for (let day = first; day <= last; day += 1) {
    const value = values.get(addDays(start, day - 1));
    if (value !== undefined) found.push(value);
  }
  return found;
}

/** Days without a value lie on the line between their neighbours. */
function fillGaps(values: readonly (number | null)[]): number[] {
  const known = values.flatMap((value, index) => (value === null ? [] : [{ index, value }]));
  return values.map((value, index) => {
    if (value !== null) return value;
    const left = known.findLast((other) => other.index < index);
    const right = known.find((other) => other.index > index);
    if (!left || !right) return (left ?? right)?.value ?? 0;
    const share = (index - left.index) / (right.index - left.index);
    return left.value + (right.value - left.value) * share;
  });
}

/**
 * Average skin temperature for each day of a cycle, from finished cycles and the current one.
 * Null until one finished cycle has enough nights to show its whole shape.
 */
export function temperatureCurve(health: Health, length: number): number[] | null {
  const values = byDate(health.snapshot.daily.sleepTemperature);
  const starts = pastStarts(health);
  const finished = finishedCycles(starts);
  const hasFullCycle = finished.some(
    (cycle) => valuesBetween(values, cycle.start, 1, cycle.length).length >= CURVE_MINIMUM_VALUES,
  );
  if (!hasFullCycle) return null;
  const last = starts.at(-1);
  const current = last ? [{ start: last, length: daysBetween(last, health.today) + 1 }] : [];
  const cycles = [...finished, ...current];
  const days = Array.from({ length }, (_, index) => {
    const reaching = cycles.filter((cycle) => index < cycle.length);
    return average(
      reaching.flatMap(({ start }) => valuesBetween(values, start, index + 1, index + 1)),
    );
  });
  return fillGaps(days);
}

function phaseIn(cycle: FinishedCycle, id: PhaseId): Phase | undefined {
  return phasesOf(cycle.length).find((phase) => phase.id === id);
}

/** Phase minus the rest of the same cycle, so slow changes between cycles do not count. */
function differenceIn(cycle: FinishedCycle, id: PhaseId, values: ValueOn): number | null {
  const phase = phaseIn(cycle, id);
  if (!phase) return null;
  const inside = valuesBetween(values, cycle.start, phase.first, phase.last);
  const rest = [
    ...valuesBetween(values, cycle.start, 1, phase.first - 1),
    ...valuesBetween(values, cycle.start, phase.last + 1, cycle.length),
  ];
  if (inside.length < PHASE_MINIMUM_VALUES || rest.length < REST_MINIMUM_VALUES) return null;
  return (average(inside) ?? 0) - (average(rest) ?? 0);
}

function riseIn(cycle: FinishedCycle, values: ValueOn): number | null {
  const phase = phaseIn(cycle, "ovulation");
  if (!phase) return null;
  const middle = Math.floor((phase.first + phase.last) / 2);
  const early = average(valuesBetween(values, cycle.start, phase.first, middle));
  const late = average(valuesBetween(values, cycle.start, middle + 1, phase.last));
  return early === null || late === null ? null : late - early;
}

function acrossCycles(
  cycles: readonly FinishedCycle[],
  read: (cycle: FinishedCycle) => number | null,
): number | null {
  const found = cycles.map(read).filter((value) => value !== null);
  return found.length < COMPARE_MINIMUM_CYCLES ? null : average(found);
}

type Wording = {
  readonly name: string;
  readonly more: string;
  readonly less: string;
  readonly size: (size: number) => string;
};

const WORDING: Record<BodyMeasure, Wording> = {
  steps: {
    name: "Đi bộ",
    more: "nhiều hơn",
    less: "ít hơn",
    size: (size) => `${wholeNumber(Math.round(size / 100) * 100)} bước`,
  },
  sleep: { name: "Giấc ngủ", more: "nhiều hơn", less: "ít hơn", size: duration },
  heart: {
    name: "Tim nghỉ",
    more: "cao hơn",
    less: "thấp hơn",
    size: (size) => `${Math.round(size)} nhịp`,
  },
  temperature: {
    name: "Nhiệt độ da",
    more: "ấm hơn",
    less: "mát hơn",
    size: (size) => `${oneDecimal(size)} °C`,
  },
};

function differenceText(measure: BodyMeasure, difference: number): string {
  const amount = Math.abs(difference);
  if (amount < NOTICEABLE[measure]) return "như mọi khi";
  const { more, less, size } = WORDING[measure];
  return `${difference > 0 ? more : less} ${size(amount)}`;
}

const MEASURES_IN: Record<PhaseId, readonly BodyMeasure[]> = {
  period: ["steps", "sleep", "heart"],
  after: ["sleep", "heart", "temperature"],
  ovulation: ["temperature", "sleep", "heart"],
  before: ["sleep", "heart", "temperature"],
};

/** Empty until two finished cycles can be compared. A measure without data is left out. */
export function bodyRows(health: Health, id: PhaseId): BodyRow[] {
  const cycles = finishedCycles(pastStarts(health));
  return MEASURES_IN[id].flatMap((measure) => {
    const values = measureValues(health, measure);
    const difference = acrossCycles(cycles, (cycle) => differenceIn(cycle, id, values));
    if (difference === null) return [];
    const { name } = WORDING[measure];
    if (measure === "temperature" && id === "ovulation") {
      const rise = acrossCycles(cycles, (cycle) => riseIn(cycle, values)) ?? 0;
      if (rise >= NOTICEABLE.temperature) return [{ name, value: "bắt đầu ấm lên" }];
    }
    return [{ name, value: differenceText(measure, difference) }];
  });
}

const NOON = 720;
const BEDTIME_NIGHTS = 14;
const BEDTIME_MINIMUM = 5;

/** Middle of the recent times of falling asleep, such as `23:28`. */
export function usualBedtime({ nights, today }: Health): string | null {
  const first = addDays(today, 1 - BEDTIME_NIGHTS);
  const afterNoon = nights
    .filter(({ date, provisional }) => date >= first && date <= today && !provisional)
    .map(({ start }) => (localMinuteOfDay(start) + NOON) % 1440);
  const middle = afterNoon.length < BEDTIME_MINIMUM ? null : median(afterNoon);
  return middle === null ? null : clockOf(middle + NOON);
}
