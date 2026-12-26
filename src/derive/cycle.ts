import { type LocalDate, readCycleSpread } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { type Health, median } from "#app/derive/health.ts";
import { shortDate } from "#shared/format.ts";
import type { Snapshot } from "#shared/snapshot.ts";

export const FIRST_GUESS_DAYS = 28;
export const PERIOD_DAYS = 5;
const SHORTEST_CYCLE = 18;
const LONGEST_CYCLE = 45;
const OVULATION_BEFORE_NEXT = 14;
const CLOSEST_STARTS_DAYS = 10;
const DAY_MS = 86_400_000;

export type PhaseId = "period" | "after" | "ovulation" | "before";

/** `first` is after `last` when a short cycle leaves no room for the phase. */
export type Phase = {
  readonly id: PhaseId;
  readonly name: string;
  readonly first: number;
  readonly last: number;
};

export type FinishedCycle = { readonly start: LocalDate; readonly length: number };

type Span = FinishedCycle & {
  /** False when two logged starts are too close or too far apart to place ovulation between. */
  readonly hasUsableLength: boolean;
  readonly nextStart: LocalDate;
  /** False when the next start was logged, so its date is known. */
  readonly nextIsEstimate: boolean;
  readonly startIsEstimate: boolean;
};

export type CycleOnDate = Span & {
  readonly day: number;
  readonly ovulation: LocalDate | null;
  /** Null after the period when the length is not usable. */
  readonly phase: Phase | null;
  readonly lateDays: number;
};

export type CycleSummary = {
  readonly start: LocalDate;
  readonly day: number;
  readonly length: number;
  /** No usable gap between two starts yet, so the length is only a first guess. */
  readonly isFirstGuess: boolean;
  readonly nextStart: LocalDate;
  /** Set when the lengths differ too much to name one day. */
  readonly range: NextRange | null;
  /** Null when the phase is not known. */
  readonly phase: string | null;
  readonly lateDays: number;
};

export type NextRange = {
  readonly from: LocalDate;
  readonly to: LocalDate;
  readonly lengths: readonly number[];
  readonly shortest: number;
  readonly longest: number;
};

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function pastStarts({ snapshot, today }: Health): LocalDate[] {
  return [...new Set(snapshot.periodStarts)].filter((date) => date <= today).toSorted();
}

/** Cycles with a logged start and end; a gap outside the limits is more likely a missed log. */
export function finishedCycles(starts: readonly LocalDate[]): FinishedCycle[] {
  return starts.flatMap((start, index) => {
    const next = starts[index + 1];
    if (next === undefined) return [];
    const length = daysBetween(start, next);
    return length >= SHORTEST_CYCLE && length <= LONGEST_CYCLE ? [{ start, length }] : [];
  });
}

export function usualLength(starts: readonly LocalDate[]): number | null {
  const middle = median(finishedCycles(starts).map(({ length }) => length));
  return middle === null ? null : Math.round(middle);
}

export const BEFORE_PERIOD = "Trước kỳ";

export function phasesOf(length: number): readonly Phase[] {
  const ovulationDay = length + 1 - OVULATION_BEFORE_NEXT;
  const afterEnd = Math.max(PERIOD_DAYS, ovulationDay - 3);
  const ovulationEnd = Math.max(PERIOD_DAYS, ovulationDay + 1);
  return [
    { id: "period", name: "Kỳ kinh", first: 1, last: PERIOD_DAYS },
    { id: "after", name: "Sau kỳ", first: PERIOD_DAYS + 1, last: afterEnd },
    { id: "ovulation", name: "Rụng trứng", first: afterEnd + 1, last: ovulationEnd },
    { id: "before", name: BEFORE_PERIOD, first: ovulationEnd + 1, last: length },
  ];
}

function phaseOn(length: number, day: number): Phase {
  const phases = phasesOf(length);
  const found = phases.find(({ last }) => day <= last) ?? phases.at(-1);
  if (!found) throw new Error(`No phase for day ${day} of ${length}`);
  return found;
}

function openSpan(
  start: LocalDate,
  length: number,
  today: LocalDate,
  date: LocalDate,
): Span | null {
  const expected = addDays(start, length);
  const isAhead = date > today && date >= expected;
  if (date > today && expected < today) return null;
  const passed = isAhead ? Math.floor(daysBetween(start, date) / length) : 0;
  const from = addDays(start, passed * length);
  return {
    start: from,
    length,
    hasUsableLength: true,
    nextStart: addDays(from, length),
    nextIsEstimate: true,
    startIsEstimate: isAhead,
  };
}

function spanOn(starts: readonly LocalDate[], today: LocalDate, date: LocalDate): Span | null {
  const start = starts.findLast((day) => day <= date);
  if (start === undefined) return null;
  const usual = usualLength(starts) ?? FIRST_GUESS_DAYS;
  const next = starts[starts.indexOf(start) + 1];
  if (next === undefined) return openSpan(start, usual, today, date);
  const [finished] = finishedCycles([start, next]);
  return {
    start,
    length: finished?.length ?? usual,
    hasUsableLength: finished !== undefined,
    nextStart: next,
    nextIsEstimate: false,
    startIsEstimate: false,
  };
}

/**
 * Null before the first logged start, and for coming days once the next period is late: any guess
 * would then rest on a start that has not happened.
 */
export function cycleOn(health: Health, date: LocalDate): CycleOnDate | null {
  const span = spanOn(pastStarts(health), health.today, date);
  if (!span) return null;
  const day = daysBetween(span.start, date) + 1;
  const { hasUsableLength } = span;
  return {
    ...span,
    day,
    ovulation: hasUsableLength ? addDays(span.start, span.length - OVULATION_BEFORE_NEXT) : null,
    phase: hasUsableLength || day <= PERIOD_DAYS ? phaseOn(span.length, day) : null,
    lateDays: Math.max(0, daysBetween(span.nextStart, date)),
  };
}

function nextRange(starts: readonly LocalDate[]): NextRange | null {
  const last = starts.at(-1);
  const spread = readCycleSpread(finishedCycles(starts).map(({ length }) => length));
  if (last === undefined || spread.status !== "irregular") return null;
  const { lengths, shortest, longest } = spread;
  return {
    from: addDays(last, shortest),
    to: addDays(last, longest),
    lengths,
    shortest,
    longest,
  };
}

/** Which days of the range can still come, once some of them have passed. */
export function daysLeft(day: number, range: NextRange): "all" | "from-today" | "only-today" {
  const passed = day - 1;
  if (passed === range.longest) return "only-today";
  return passed > range.shortest ? "from-today" : "all";
}

/** Today's place in the cycle, or null when no start has been logged. */
export function readCycle(health: Health): CycleSummary | null {
  const current = cycleOn(health, health.today);
  if (!current?.phase) return null;
  const { start, day, length, nextStart, phase } = current;
  const starts = pastStarts(health);
  const range = nextRange(starts);
  return {
    start,
    day,
    length,
    isFirstGuess: usualLength(starts) === null,
    nextStart,
    range,
    phase: range && phase.id !== "period" ? null : phase.name,
    lateDays: range ? Math.max(0, daysBetween(range.to, health.today)) : current.lateDays,
  };
}

export type PeriodAction =
  | { readonly kind: "log" | "remove"; readonly label: string }
  | { readonly kind: "none"; readonly reason: string };

type LogFacts = Pick<Snapshot, "source" | "periodStarts"> & {
  readonly today: LocalDate;
  /** Starts of the sample that the server cannot remove. */
  readonly builtIn: readonly LocalDate[];
};

/** What the button may do for the selected day. */
export function periodAction(facts: LogFacts, date: LocalDate): PeriodAction {
  const { source, periodStarts, today, builtIn } = facts;
  const isToday = date === today;
  if (date > today) return { kind: "none", reason: "Ngày này chưa tới nên chưa ghi được." };
  if (periodStarts.includes(date)) {
    return source === "sample" && builtIn.includes(date)
      ? { kind: "none", reason: `Kỳ ${shortDate(date)} là số liệu mẫu nên không bỏ được.` }
      : { kind: "remove", label: `Đã ghi kỳ ${isToday ? "mới" : shortDate(date)}. Bỏ ghi` };
  }
  const near = periodStarts.find(
    (start) => Math.abs(daysBetween(start, date)) <= CLOSEST_STARTS_DAYS,
  );
  if (near !== undefined) {
    const reason = `Đã có kỳ bắt đầu ${shortDate(near)}. Hai kỳ cần cách nhau hơn 10 ngày.`;
    return { kind: "none", reason };
  }
  return { kind: "log", label: `Kỳ bắt đầu ${isToday ? "hôm nay" : shortDate(date)}` };
}
