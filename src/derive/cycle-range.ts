import { addDays } from "tinh-toan/time.ts";
import type { LocalDate } from "tinh-toan";
import { type CycleSummary, type NextRange, PERIOD_DAYS, daysLeft } from "#app/derive/cycle.ts";
import type { Pill, Sentence } from "#app/derive/sentence.ts";
import type { TextCard } from "#app/derive/sleep-cards.ts";
import type { Point } from "#app/ui/curve.ts";
import { shortDate } from "#shared/format.ts";

const LAST_X = 326;
const MIDDLE_Y = 72;
const DOT_GAP = 14;
const DOTS_HEIGHT = 40;
/** Where the name of today fits between the two dates under the strip. */
const NAME_FIRST_X = 72;
const NAME_ROOM = 46;

export type RangeStrip = {
  readonly from: { readonly x: number; readonly date: string };
  readonly to: { readonly x: number; readonly date: string };
  readonly todayX: number;
  readonly isTodayNamed: boolean;
  readonly startDate: string;
  readonly label: string;
  /** One for each past cycle, stacked when two were equally long. */
  readonly dots: readonly Point[];
};

export type CycleRange = {
  readonly sentence: Sentence;
  readonly strip: RangeStrip;
  readonly why: TextCard;
  /** Null during the period, the one part of the cycle that is known. */
  readonly adviceOff: TextCard | null;
};

const COUNTS: Readonly<Record<number, string>> = { 3: "Ba", 4: "Bốn", 5: "Năm", 6: "Sáu" };

function dotsFor(lengths: readonly number[], xOf: (day: number) => number): Point[] {
  return [...new Set(lengths)].flatMap((length) => {
    const same = lengths.filter((other) => other === length).length;
    const gap = Math.min(DOT_GAP, DOTS_HEIGHT / Math.max(1, same - 1));
    return Array.from({ length: same }, (_, index): Point => [
      xOf(length),
      MIDDLE_Y + (index - (same - 1) / 2) * gap,
    ]);
  });
}

function stripLabel(start: LocalDate, day: number, range: NextRange): string {
  const last = `Kỳ gần nhất bắt đầu ${shortDate(start)}.`;
  const left = daysLeft(day, range);
  if (left === "only-today") return `${last} Kỳ tới có thể bắt đầu hôm nay.`;
  const from = left === "all" ? shortDate(range.from) : "nay";
  return `${last} Kỳ tới có thể bắt đầu từ ${from} đến ${shortDate(range.to)}.`;
}

function stripFor({ start, day, range }: CycleSummary): RangeStrip | null {
  if (!range) return null;
  const { shortest, longest, lengths, from, to } = range;
  const xOf = (days: number) => (days * LAST_X) / longest;
  const todayX = xOf(day - 1);
  const fromX = xOf(shortest);
  return {
    from: { x: fromX, date: shortDate(from) },
    to: { x: LAST_X, date: shortDate(to) },
    todayX,
    isTodayNamed: todayX >= NAME_FIRST_X && todayX <= fromX - NAME_ROOM,
    startDate: shortDate(start),
    label: stripLabel(start, day, range),
    dots: dotsFor(lengths, xOf),
  };
}

const pill = (text: string): Pill => ({ pill: text, tone: "screen" });

function sentenceFor({ start, day, range }: CycleSummary): Sentence {
  if (day <= PERIOD_DAYS) {
    const end = shortDate(addDays(start, PERIOD_DAYS - 1));
    return ["Ngày ", pill(String(day)), " của kỳ kinh, thường hết vào ", pill(end), "."];
  }
  if (!range) return [];
  const unsure = ". Chưa đoán được đúng ngày.";
  const to = pill(shortDate(range.to));
  const left = daysLeft(day, range);
  if (left === "only-today") return ["Kỳ tới có thể bắt đầu ", pill("hôm nay"), unsure];
  if (left === "from-today") return ["Kỳ tới khoảng từ nay đến ", to, unsure];
  return ["Kỳ tới khoảng từ ", pill(shortDate(range.from)), " đến ", to, unsure];
}

/** Null while the cycles are regular enough to name one day. */
export function readCycleRange(cycle: CycleSummary | null): CycleRange | null {
  const strip = cycle && stripFor(cycle);
  if (!cycle?.range || !strip) return null;
  const { lengths, shortest, longest } = cycle.range;
  return {
    sentence: sentenceFor(cycle),
    strip,
    why: {
      title: "Vì sao là một khoảng ngày?",
      note: `${COUNTS[lengths.length] ?? lengths.length} chu kỳ gần đây dài ngắn không đều, từ ${shortest} đến ${longest} ngày. Lệch như vậy thì chọn một ngày sẽ dễ sai. App cũng không đoán ngày rụng trứng.`,
    },
    adviceOff:
      cycle.day <= PERIOD_DAYS
        ? null
        : {
            title: "Gợi ý theo giai đoạn đang tắt",
            note: "App chưa chắc bạn đang ở giai đoạn nào, nên không gợi ý tập hay việc theo chu kỳ. Nếu thấy lo về chu kỳ, bạn hỏi bác sĩ nhé.",
          },
  };
}
