import { describe, expect, it } from "vitest";
import { valuesBefore } from "./test-helpers.ts";
import { compareToUsual, usualRange } from "./usual-range.ts";

const date = "2026-12-24";

describe("usualRange", () => {
  it("builds a band around the middle value", () => {
    const range = usualRange("hrv", valuesBefore(date, 14, [45, 47, 49]), date);
    expect(range).toMatchObject({ status: "ok", days: 14 });
    expect(range).toHaveProperty("low", expect.closeTo(47 - 2 * 1.4826 * 2, 5));
    expect(range).toHaveProperty("high", expect.closeTo(47 + 2 * 1.4826 * 2, 5));
  });

  it("barely moves when a few readings are wild", () => {
    const calm = valuesBefore(date, 20, [55, 56, 57, 58, 59]);
    const wild = calm.map((item, index) => (index < 3 ? { ...item, value: 180 } : item));
    const range = usualRange("restingHeartRate", wild, date);
    expect(range.status === "ok" && range.high).toBeLessThan(65);
  });

  it("leaves out the judged day, later days and days beyond the lookback", () => {
    const history = valuesBefore(date, 14, [57]);
    const extra = [
      { date, value: 500 },
      { date: "2026-12-25", value: 500 },
      { date: "2026-11-23", value: 500 },
    ];
    expect(usualRange("restingHeartRate", [...history, ...extra], date)).toMatchObject({
      days: 14,
    });
  });

  it("keeps a minimum width when every reading is the same", () => {
    expect(usualRange("restingHeartRate", valuesBefore(date, 14, [57]), date)).toMatchObject({
      low: 55,
      high: 59,
    });
  });

  it("needs fourteen usable days", () => {
    const history = valuesBefore(date, 14, [57]);
    const broken = history.map((item, index) =>
      index === 0 ? { ...item, value: Number.NaN } : item,
    );
    expect(usualRange("hrv", broken, date)).toEqual({
      status: "not-enough-data",
      have: 13,
      need: 14,
    });
    expect(usualRange("hrv", [], date)).toMatchObject({ have: 0 });
  });

  it("counts a repeated date once", () => {
    const history = valuesBefore(date, 13, [57]);
    expect(usualRange("hrv", [...history, ...history], date)).toMatchObject({ have: 13 });
  });
});

describe("compareToUsual", () => {
  const history = valuesBefore(date, 14, [57]);
  const positionOf = (value: number) =>
    compareToUsual("restingHeartRate", [...history, { date, value }], date);

  it("places values below, within and above, with edges within", () => {
    expect(positionOf(54)).toMatchObject({ position: "below" });
    expect(positionOf(55)).toMatchObject({ position: "within" });
    expect(positionOf(59)).toMatchObject({ position: "within" });
    expect(positionOf(60)).toMatchObject({ position: "above", value: 60, low: 55, high: 59 });
  });

  it("separates a missing value from too little history", () => {
    expect(compareToUsual("hrv", history, date)).toEqual({ status: "no-value" });
    expect(compareToUsual("hrv", [{ date, value: 40 }], date)).toMatchObject({
      status: "not-enough-data",
    });
  });

  it("keeps a decimal value on the edge within, despite rounding", () => {
    const temperatures = valuesBefore(date, 20, [34.1, 34.2, 34.3]);
    const position = (value: number) =>
      compareToUsual("sleepTemperature", [...temperatures, { date, value }], date);
    expect(position(33.9)).toMatchObject({ position: "within" });
    expect(position(33.8)).toMatchObject({ position: "below" });
  });
});
