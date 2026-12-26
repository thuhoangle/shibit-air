import type { Comparison, Position } from "tinh-toan";
import { type Health, datesEndingOn, valueOn } from "#app/derive/health.ts";
import { type HeartMeasure, compareVital, printVital } from "#app/derive/vitals.ts";
import type { Point } from "#app/ui/curve.ts";

export type VitalCard = {
  readonly value: string | null;
  readonly verdict: string;
  readonly isUnusual: boolean;
  readonly usual: string;
  /** Null for a night without a reading. The last one is last night. */
  readonly points: readonly (Point | null)[];
  readonly hasBand: boolean;
};

export type ChartArea = {
  readonly nights: number;
  readonly left: number;
  readonly right: number;
  readonly bandTop: number;
  readonly bandHeight: number;
  /** The last dot must clear the rounded corner of the card. */
  readonly lowest: number;
};

const HIGHEST = 72;

const VERDICTS: Record<Position, string> = {
  above: "Hơi cao",
  below: "Hơi thấp",
  within: "Như mọi khi",
};

function describe(measure: HeartMeasure, comparison: Comparison, reading: number | null) {
  const value = reading === null ? null : String(Math.round(reading));
  if (comparison.status === "no-value") return { value, verdict: "", usual: "Đêm qua chưa có số" };
  if (comparison.status === "not-enough-data") {
    return { value, verdict: "", usual: `Cần thêm ${comparison.need - comparison.have} đêm để so` };
  }
  const printed = printVital(measure, comparison);
  return {
    value: printed.value,
    verdict: VERDICTS[comparison.position],
    usual: `Thường ${printed.band}`,
  };
}

export function readVitalCard(health: Health, measure: HeartMeasure, area: ChartArea): VitalCard {
  const comparison = compareVital(health, measure);
  const values = datesEndingOn(health.today, area.nights).map((date) =>
    valueOn(health, measure, date),
  );
  const known = values.filter((value) => value !== null);
  const hasBand = comparison.status === "ok";
  const high = hasBand ? comparison.high : Math.max(...known);
  const low = hasBand ? comparison.low : Math.min(...known);
  const perUnit = area.bandHeight / Math.max(high - low, 1);
  const step = (area.right - area.left) / (area.nights - 1);
  return {
    ...describe(measure, comparison, values.at(-1) ?? null),
    isUnusual: hasBand && comparison.position !== "within",
    points: values.map((reading, index) => {
      if (reading === null) return null;
      const y = area.bandTop + (high - reading) * perUnit;
      return [area.left + index * step, Math.max(HIGHEST, Math.min(area.lowest, y))];
    }),
    hasBand,
  };
}
