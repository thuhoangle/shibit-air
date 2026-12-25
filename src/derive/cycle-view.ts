import type { LocalDate } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { type BodyRow, bodyRows, temperatureCurve, usualBedtime } from "#app/derive/cycle-body.ts";
import { curveHeights } from "#app/derive/cycle-curve.ts";
import {
  type CycleOnDate,
  type Phase,
  type PhaseId,
  FIRST_GUESS_DAYS,
  PERIOD_DAYS,
  cycleOn,
  daysBetween,
  phasesOf,
  readCycle,
} from "#app/derive/cycle.ts";
import type { Health } from "#app/derive/health.ts";
import type { Pill, Sentence } from "#app/derive/sentence.ts";
import { shortDate, shortWeekday, weekdayIndex } from "#shared/format.ts";

export const FIRST_WEEK = -2;
export const LAST_WEEK = 3;

export type CycleDay = {
  readonly date: LocalDate;
  readonly weekday: string;
  readonly number: number;
  readonly label: string;
  readonly phase: PhaseId | null;
  readonly isFuture: boolean;
  /** Estimated ovulation or an expected start. */
  readonly isMarked: boolean;
};

export type Week = { readonly title: string; readonly days: readonly CycleDay[] };

/** `at` is the middle of the name, as a share of the width. */
export type PhaseLabel = { readonly id: PhaseId; readonly name: string; readonly at: number };

export type CurveView = {
  /** One height per cycle day in the 390×176 drawing. */
  readonly heights: readonly number[];
  readonly day: number;
  readonly ovulationDay: number;
  readonly ovulationDate: string;
  readonly nextDate: string;
  readonly phases: readonly Phase[];
  readonly labels: readonly PhaseLabel[];
};

export type PhaseAdvice = {
  readonly move: string;
  readonly work: string;
  readonly sleep: string;
};

export type CycleView = {
  readonly dateNote: string;
  readonly sentence: Sentence;
  /** Set while the length is only a first guess. */
  readonly guess: string | null;
  readonly phase: PhaseId;
  readonly phaseName: string;
  readonly curve: CurveView | null;
  /** Set when the two starts around the day leave no room for an estimate. */
  readonly curveGap: string | null;
  readonly adviceTitle: string;
  readonly advice: PhaseAdvice;
  readonly about: string;
  readonly body: readonly BodyRow[];
};

const pill = (text: string): Pill => ({ pill: text, tone: "screen" });

/** Room between the middles of neighbouring names on a 360px screen, as shares of the width. */
const ROOM = { period: 0.075, periodToAfter: 0.144, toOvulation: 0.179, toBefore: 0.2 } as const;

/** Names sit under their phase, moved apart when short or long cycles would make them touch. */
export function phaseLabels(length: number): PhaseLabel[] {
  const middle = ({ first, last }: Phase) => (first + last - 1) / 2 / length;
  const [period, after, ovulation, before] = phasesOf(length);
  if (!period || !after || !ovulation || !before) return [];
  const periodAt = Math.max(ROOM.period, middle(period));
  const ovulationAt = Math.max(middle(ovulation), periodAt + ROOM.toOvulation);
  const afterAt = Math.min(middle(after), ovulationAt - ROOM.toOvulation);
  const labels = [
    { id: period.id, name: period.name, at: periodAt },
    { id: after.id, name: after.name, at: afterAt },
    { id: ovulation.id, name: ovulation.name, at: ovulationAt },
    { id: before.id, name: before.name, at: Math.max(middle(before), ovulationAt + ROOM.toBefore) },
  ];
  return labels.filter(({ id }) => id !== "after" || afterAt >= periodAt + ROOM.periodToAfter);
}

function curveView(health: Health, cycle: CycleOnDate): CurveView | null {
  const { ovulation } = cycle;
  const temperatures = ovulation && temperatureCurve(health, cycle.length);
  if (!temperatures) return null;
  return {
    heights: curveHeights(temperatures),
    day: Math.min(cycle.day, cycle.length),
    ovulationDay: daysBetween(cycle.start, ovulation) + 1,
    ovulationDate: shortDate(ovulation),
    nextDate: shortDate(cycle.nextStart),
    labels: phaseLabels(cycle.length),
    phases: phasesOf(cycle.length).filter(({ first, last }) => first <= last),
  };
}

function curveGap({ start, nextStart, hasUsableLength }: CycleOnDate): string | null {
  if (hasUsableLength) return null;
  const days = daysBetween(start, nextStart);
  return `Hai kỳ này cách nhau ${days} ngày nên app không đoán ngày rụng trứng.`;
}

function isExpectedStart(cycle: CycleOnDate, date: LocalDate): boolean {
  const isDueNow = cycle.nextIsEstimate && cycle.nextStart === date;
  return isDueNow || (cycle.startIsEstimate && cycle.day === 1);
}

function plainSentence(cycle: CycleOnDate, date: LocalDate): Sentence {
  const { phase, nextStart, nextIsEstimate } = cycle;
  if (phase?.id === "period") {
    const end = shortDate(addDays(cycle.start, PERIOD_DAYS - 1));
    return ["Ngày ", pill(String(cycle.day)), " của kỳ kinh, thường hết vào ", pill(end), "."];
  }
  const next = pill(shortDate(nextStart));
  if (cycle.ovulation === date) {
    return ["Rụng trứng ước tính ", pill(shortDate(date)), ", kỳ sau ", next, "."];
  }
  const joint = nextIsEstimate ? " nữa tới\nkỳ, khoảng " : " nữa tới\nkỳ, vào ";
  return ["Còn ", pill(`${daysBetween(date, nextStart)} ngày`), joint, next, "."];
}

type SentenceFacts = {
  readonly date: LocalDate;
  readonly today: LocalDate;
};

function sentenceWithoutCycle({ date, today }: SentenceFacts): Sentence {
  if (date > today) return ["Chưa đủ số để đoán ngày này."];
  return ["Chưa ghi kỳ nào trước ngày ", pill(shortDate(date)), "."];
}

function sentenceFor(cycle: CycleOnDate | null, facts: SentenceFacts): Sentence {
  if (!cycle) return sentenceWithoutCycle(facts);
  const { date, today } = facts;
  if (isExpectedStart(cycle, date)) {
    const when = date === today ? "hôm nay" : shortDate(date);
    return ["Kỳ mới khoảng ", pill(when), ", thường kéo dài ", pill(`${PERIOD_DAYS} ngày`), "."];
  }
  if (cycle.nextIsEstimate && cycle.lateDays > 0) {
    return ["Ngày ", pill(String(cycle.day)), " từ kỳ gần nhất."];
  }
  return plainSentence(cycle, date);
}

const ADVICE: Record<PhaseId, PhaseAdvice> = {
  period: {
    move: "Đi bộ hoặc yoga nhẹ",
    work: "Việc nhẹ, nghỉ giữa giờ",
    sleep: "Chườm ấm, ngủ đủ giấc",
  },
  after: {
    move: "Chạy bộ hoặc đạp xe",
    work: "Việc khó, nếu thấy khỏe",
    sleep: "Giữ giờ ngủ đều",
  },
  ovulation: {
    move: "Tập như thường, nghe cơ thể",
    work: "Việc khó, nếu thấy khỏe",
    sleep: "Phòng mát hơn nếu thấy nóng",
  },
  before: {
    move: "Đi bộ nhanh hoặc yoga",
    work: "Một việc khó, còn lại việc nhẹ",
    sleep: "Ngủ sớm hơn 20 phút",
  },
};

const ABOUT: Record<PhaseId, string> = {
  period: "Nhiều người có thể đau bụng một hai ngày đầu, rồi nhẹ dần.",
  after: "Năng lượng có thể tăng dần trở lại.",
  ovulation: "Sau khi rụng trứng, nhiệt độ cơ thể thường nhích lên một chút.",
  before: "Vài ngày cuối có thể mệt hơn, khó ngủ hoặc căng ngực.",
};

function adviceFor(health: Health, phase: PhaseId): PhaseAdvice {
  const bedtime = phase === "after" ? usualBedtime(health) : null;
  return bedtime ? { ...ADVICE.after, sleep: `Giữ giờ ngủ quen ${bedtime}` } : ADVICE[phase];
}

function dateNote(date: LocalDate, today: LocalDate): string {
  if (date === today) return "Hôm nay";
  return date > today ? `${shortDate(date)}, dự đoán` : shortDate(date);
}

function adviceTitle(selected: CycleOnDate | null, date: LocalDate, today: LocalDate): string {
  const isForToday = date === today || !selected?.phase;
  return isForToday ? "Hôm nay hợp với" : `Ngày ${shortDate(date)} hợp với`;
}

const FIRST_GUESS_NOTE = `Chưa đủ số nên app tạm đoán chu kỳ ${FIRST_GUESS_DAYS} ngày.`;

/** Null when no start has been logged. A day without a known phase shows today's. */
export function cycleView(health: Health, date: LocalDate): CycleView | null {
  const { today } = health;
  const summary = readCycle(health);
  const current = cycleOn(health, today);
  if (!summary || !current?.phase) return null;
  const { isFirstGuess } = summary;
  const selected = cycleOn(health, date);
  const cycle = selected ?? current;
  const phase = selected?.phase ?? current.phase;
  return {
    dateNote: dateNote(date, today),
    sentence: sentenceFor(selected, { date, today }),
    guess: isFirstGuess ? FIRST_GUESS_NOTE : null,
    phase: phase.id,
    phaseName: phase.name,
    curve: curveView(health, cycle),
    curveGap: curveGap(cycle),
    adviceTitle: adviceTitle(selected, date, today),
    advice: adviceFor(health, phase.id),
    about: `Khoảng ${phase.last - phase.first + 1} ngày. ${ABOUT[phase.id]}`,
    body: bodyRows(health, phase.id),
  };
}

function estimateOn(cycle: CycleOnDate | null, date: LocalDate): string | null {
  if (!cycle) return null;
  if (cycle.ovulation === date) return "ước tính rụng trứng";
  return isExpectedStart(cycle, date) ? "ước tính vào kỳ" : null;
}

function dayView(health: Health, date: LocalDate): CycleDay {
  const isToday = date === health.today;
  const cycle = cycleOn(health, date);
  const phase = cycle?.phase;
  const estimate = estimateOn(cycle, date);
  const meaning = estimate ?? phase?.name;
  return {
    date,
    weekday: isToday ? "Nay" : shortWeekday(date),
    number: Number(date.slice(8)),
    label: [isToday ? "Hôm nay" : null, shortDate(date), meaning].filter(Boolean).join(", "),
    phase: phase?.id ?? null,
    isFuture: date > health.today,
    isMarked: estimate !== null,
  };
}

function weekDates(today: LocalDate, offset: number): LocalDate[] {
  const sinceMonday = (weekdayIndex(today) + 6) % 7;
  const monday = addDays(today, offset * 7 - sinceMonday);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function weekOf(health: Health, offset: number): Week {
  const dates = weekDates(health.today, offset);
  const [monday = health.today] = dates;
  const title =
    offset === 0 ? "Tuần này" : `${shortDate(monday)} đến ${shortDate(addDays(monday, 6))}`;
  return { title, days: dates.map((date) => dayView(health, date)) };
}

export type LogWeek = readonly Pick<
  CycleDay,
  "date" | "weekday" | "number" | "label" | "isFuture"
>[];

/** The same days without any phase or estimate. */
export function logWeekOf({ today }: Health, offset: number): LogWeek {
  return weekDates(today, offset).map((date) => {
    const isFuture = date > today;
    const name = shortDate(date);
    return {
      date,
      weekday: date === today ? "Nay" : shortWeekday(date),
      number: Number(date.slice(8)),
      label: isFuture ? `Ngày ${name}, chưa tới` : `Ngày ${name}`,
      isFuture,
    };
  });
}
