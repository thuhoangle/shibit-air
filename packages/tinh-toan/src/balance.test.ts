import { describe, expect, it } from "vitest";
import { sleepBalance } from "./balance.ts";
import { local } from "./test-helpers.ts";
import { addDays } from "./time.ts";

const now = local("2026-12-24T09:00");
const night = (date: string, minutesAsleep: number | null, provisional = false) => ({
  date,
  minutesAsleep,
  provisional,
});
const lastNights = (minutes: readonly (number | null)[], last = "2026-12-24") => ({
  nights: minutes.map((value, index) => night(addDays(last, index - minutes.length + 1), value)),
  otherSleeps: [],
});

describe("sleepBalance", () => {
  it("lets surplus minutes cancel shortfall minutes one for one", () => {
    const result = sleepBalance(lastNights([375, 435, 465, 405, 435]), now);
    expect(result).toMatchObject({
      status: "ok",
      shortfallMinutes: 90,
      surplusMinutes: 30,
      balanceMinutes: -60,
      todayPending: false,
    });
    expect(result.days.map((item) => item.shortfallMinutes)).toEqual([60, 0, 0, 30, 0]);
  });

  it("reports missing nights without counting them", () => {
    const result = sleepBalance(lastNights([435, null, 435, 435, 435, 435]), now);
    expect(result).toMatchObject({ status: "ok", balanceMinutes: 0 });
    expect(result.missingDates).toHaveLength(9);
    expect(result.missingDates).toContain("2026-12-20");
  });

  it("needs five nights, and the edge is inclusive", () => {
    expect(sleepBalance(lastNights([400, 400, 400, 400, 400]), now).status).toBe("ok");
    expect(sleepBalance(lastNights([400, 400, 400, 400]), now)).toMatchObject({
      status: "not-enough-data",
      have: 4,
      need: 5,
    });
    expect(sleepBalance(lastNights([]), now)).toMatchObject({ status: "not-enough-data", have: 0 });
  });

  it("ends the period yesterday while last night has not arrived", () => {
    const result = sleepBalance(
      lastNights(
        Array.from({ length: 14 }, () => 435),
        "2026-12-23",
      ),
      local("2026-12-24T02:00"),
    );
    expect(result.todayPending).toBe(true);
    expect(result.missingDates).toEqual([]);
    expect(result.days).toHaveLength(14);
  });

  it("ignores nights older than the period and in the future", () => {
    const result = sleepBalance(
      {
        nights: [
          ...lastNights([435, 435, 435, 435, 435]).nights,
          night("2026-12-10", 0),
          night("2026-12-25", 0),
        ],
        otherSleeps: [],
      },
      now,
    );
    expect(result).toMatchObject({ status: "ok", shortfallMinutes: 0 });
    expect(result.days).toHaveLength(5);
  });

  it("uses the local date where the user is now", () => {
    const instant = local("2026-12-25T01:00", 7);
    const inNewYork = { at: instant.at, offsetMinutes: -300 };
    const nights = lastNights([435, 435, 435, 435, 435]);
    expect(sleepBalance(nights, instant).todayPending).toBe(true);
    expect(sleepBalance(nights, inNewYork).todayPending).toBe(false);
  });

  it("follows an edited target and refuses an impossible one", () => {
    const nights = lastNights([435, 435, 435, 435, 435]);
    expect(sleepBalance(nights, now, { targetMinutes: 480 })).toMatchObject({
      balanceMinutes: -225,
    });
    expect(() => sleepBalance(nights, now, { targetMinutes: 0 })).toThrow(/targetMinutes/);
  });

  it("adds naps and evening dozes to the day they ended on", () => {
    const { nights } = lastNights([435, 435, 435, 435, 375]);
    const otherSleeps = [night("2026-12-24", 40), night("2026-12-24", 20)];
    const result = sleepBalance({ nights, otherSleeps }, now);
    expect(result).toMatchObject({ status: "ok", balanceMinutes: 0 });
    expect(result.days.at(-1)).toMatchObject({ minutesAsleep: 435, napMinutes: 60 });
  });

  it("does not treat a nap as a day when the night is missing", () => {
    const result = sleepBalance({ nights: [], otherSleeps: [night("2026-12-24", 65)] }, now);
    expect(result).toMatchObject({ days: [], todayPending: true, have: 0 });
  });

  it("ignores differences of up to ten minutes and counts larger ones in full", () => {
    const result = sleepBalance(lastNights([425, 445, 424, 446, 434]), now);
    expect(result).toMatchObject({ shortfallMinutes: 11, surplusMinutes: 11 });
    expect(result.days[0]?.differenceMinutes).toBe(-10);
  });

  it("carries the provisional mark through from a night or a nap", () => {
    const done = night("2026-12-24", 400);
    const unfinished = night("2026-12-24", 40, true);
    const provisional = (nights: (typeof done)[], otherSleeps: (typeof done)[]) =>
      sleepBalance({ nights, otherSleeps }, now).days[0]?.provisional;
    expect(provisional([unfinished], [])).toBe(true);
    expect(provisional([done], [unfinished])).toBe(true);
    expect(provisional([done], [])).toBe(false);
  });

  it("leaves a day out while one of its sleeps has no known length", () => {
    const { nights } = lastNights([435, 435, 435, 435, 435, 350, 435], "2026-12-24");
    const otherSleeps = [night("2026-12-23", null)];
    const result = sleepBalance({ nights, otherSleeps }, now);
    expect(result).toMatchObject({ status: "ok", balanceMinutes: 0 });
    expect(result.missingDates).toContain("2026-12-23");
  });
});
