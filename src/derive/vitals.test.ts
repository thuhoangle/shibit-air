import type { Position } from "tinh-toan";
import { describe, expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { readTrend } from "#app/derive/trends.ts";
import { readVitalCard } from "#app/derive/vital-card.ts";
import { printSleep, printVital } from "#app/derive/vitals.ts";
import { createSample } from "#shared/sample.ts";

const judged = (value: number, low: number, high: number, position: Position) => ({
  value,
  low,
  high,
  position,
});

describe("a printed value agrees with the printed band", () => {
  test.each([
    ["rounds to an edge", judged(41.6, 42, 48, "below"), "41,6", "42–48"],
    ["sits between the edge and its rounding", judged(42.3, 42.4, 48.4, "below"), "42", "43–48"],
    ["is above by less than a rounding", judged(48.6, 42.4, 48.55, "above"), "49", "42–48"],
    ["needs a second extra digit", judged(42.97, 43, 48, "below"), "42,97", "43–48"],
    ["is inside", judged(42.45, 42.4, 48.4, "within"), "42", "42–48"],
  ])("HRV that %s", (_, comparison, value, band) => {
    expect(printVital("hrv", comparison)).toEqual({ value, band });
  });

  test("sleep length in whole minutes", () => {
    expect(printSleep(judged(390, 390.4, 440, "below"))).toEqual({
      value: "6\u00a0giờ 30\u00a0phút",
      band: "6\u00a0giờ 31\u00a0phút–7\u00a0giờ 20\u00a0phút",
    });
  });

  test("the trend and the vital card use it", () => {
    const sample = createSample();
    const hrv = sample.daily.hrv.map(({ date }) => ({
      date,
      value: date === "2026-12-25" ? 41.6 : 45,
    }));
    const health = readHealth({ ...sample, daily: { ...sample.daily, hrv } }, 0);
    const { sentence, chart } = readTrend(health, "hrv");
    expect(plainText(sentence)).toContain("Đêm qua 41,6 ms, dưới mức quen.");
    expect(chart?.band?.text).toBe("42–48 ms");
    expect(chart?.nights.at(-1)?.label).toContain("41,6 ms");
    const area = { nights: 14, left: 0, right: 100, bandTop: 85, bandHeight: 30, lowest: 142 };
    expect(readVitalCard(health, "hrv", area)).toMatchObject({
      value: "41,6",
      verdict: "Hơi thấp",
      usual: "Thường 42–48",
    });
  });
});
