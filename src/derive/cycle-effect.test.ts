import type { DailyValue } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { expect, test } from "vitest";
import { compareBeforePeriod } from "#app/derive/cycle-effect.ts";

const STARTS = ["2026-01-01", "2026-01-29", "2026-02-26"];

function days(from: string, count: number, valueOn: (date: string) => number): DailyValue[] {
  return Array.from({ length: count }, (_, index) => {
    const date = addDays(from, index);
    return { date, value: valueOn(date) };
  });
}

const isBeforePeriod = (date: string) =>
  STARTS.some((start) => date < start && date >= addDays(start, -14));
const raised = days("2026-01-01", 60, (date) => (isBeforePeriod(date) ? 60 : 57));

test("compares the 14 days before each period with the rest of the cycle", () => {
  expect(compareBeforePeriod(raised, STARTS)).toEqual({ status: "ok", cycles: 2, difference: 3 });
});

test("reports a lower value before the period as negative", () => {
  const lowered = days("2026-01-01", 60, (date) => (isBeforePeriod(date) ? 55 : 57));
  expect(compareBeforePeriod(lowered, STARTS)).toMatchObject({ difference: -2 });
});

test("the cycle still running does not count", () => {
  expect(compareBeforePeriod(raised, STARTS.slice(0, 2))).toEqual({
    status: "not-enough-data",
    have: 1,
    need: 2,
  });
});

test("a cycle with few recorded days in one phase does not count", () => {
  const patchy = raised.filter(({ date }) => date > "2026-01-10");
  expect(compareBeforePeriod(patchy, STARTS)).toMatchObject({ status: "not-enough-data", have: 1 });
});

test("a period that was not logged does not create a long false cycle", () => {
  const values = days("2026-01-01", 120, () => 57);
  const starts = ["2026-01-01", "2026-02-26", "2026-03-26"];
  expect(compareBeforePeriod(values, starts)).toMatchObject({ status: "not-enough-data", have: 1 });
});

test("no periods or no values", () => {
  expect(compareBeforePeriod(raised, [])).toMatchObject({ status: "not-enough-data", have: 0 });
  expect(compareBeforePeriod([], STARTS)).toMatchObject({ status: "not-enough-data", have: 0 });
});
