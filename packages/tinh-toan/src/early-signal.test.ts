import { describe, expect, it } from "vitest";
import { earlySignal } from "./early-signal.ts";
import { valuesBefore } from "./test-helpers.ts";
import { addDays } from "./time.ts";
import type { DailyValue } from "./types.ts";

const date = "2026-12-24";
/** Twenty steady days, then the given latest values ending on `date`; null leaves a day out. */
const series = (usual: number, latest: readonly (number | null)[]): DailyValue[] => {
  const first = addDays(date, 1 - latest.length);
  const recent = latest.flatMap((value, index) =>
    value === null ? [] : [{ date: addDays(first, index), value }],
  );
  return [...valuesBefore(first, 20, [usual]), ...recent];
};

describe("earlySignal", () => {
  it("flags two measures outside their range on the same day", () => {
    const result = earlySignal(
      {
        restingHeartRate: series(57, [65]),
        hrv: series(47, [30]),
        breathingRate: series(14, [14]),
      },
      date,
    );
    expect(result).toMatchObject({
      status: "different-from-usual",
      severalTogether: true,
      streaks: [],
      notJudged: ["sleepTemperature"],
    });
    expect(result.outside.map(({ measure, position }) => [measure, position])).toEqual([
      ["restingHeartRate", "above"],
      ["hrv", "below"],
    ]);
  });

  it("stays quiet for one measure on one day but still lists it", () => {
    const result = earlySignal({ restingHeartRate: series(57, [65]), hrv: series(47, [47]) }, date);
    expect(result.status).toBe("nothing-to-flag");
    expect(result.outside).toHaveLength(1);
  });

  it("flags one measure on the third day in a row, not the second", () => {
    const steady = series(47, [47]);
    expect(earlySignal({ restingHeartRate: series(57, [65, 65]), hrv: steady }, date).status).toBe(
      "nothing-to-flag",
    );
    const result = earlySignal({ restingHeartRate: series(57, [64, 65, 66]), hrv: steady }, date);
    expect(result).toMatchObject({ status: "different-from-usual", severalTogether: false });
    expect(result).toHaveProperty(
      "streaks.0.days",
      [64, 65, 66].map((value) => expect.objectContaining({ value })),
    );
  });

  it.each([
    ["a missing day", [65, null, 65]],
    ["a change of direction", [65, 45, 65]],
    ["a normal day", [65, 57, 65]],
  ])("ends a streak at %s", (_, latest) => {
    const history = { restingHeartRate: series(57, latest), hrv: series(47, [47]) };
    expect(earlySignal(history, date).status).toBe("nothing-to-flag");
  });

  it("says there is not enough data instead of calling it normal", () => {
    expect(earlySignal({}, date)).toMatchObject({ status: "not-enough-data", outside: [] });
    expect(earlySignal({ hrv: series(47, [47]) }, date).status).toBe("not-enough-data");
    expect(
      earlySignal({ hrv: series(47, [null]), restingHeartRate: series(57, [null]) }, date).status,
    ).toBe("not-enough-data");
  });
});
