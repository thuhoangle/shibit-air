import { describe, expect, it } from "vitest";
import { planBedtime } from "./bedtime.ts";
import type { BedtimeInput, BedtimeOptions, BedtimePlan } from "./bedtime.ts";
import { local } from "./test-helpers.ts";
import { MINUTE_MS } from "./time.ts";
import type { Stamp } from "./time.ts";

const VIETNAM = "Asia/Ho_Chi_Minh";
const clock = ({ at, offsetMinutes }: Stamp): string =>
  new Date(at + offsetMinutes * MINUTE_MS).toISOString().slice(0, 16);

function input(now: string, events: readonly string[], offsetHours = 7): BedtimeInput {
  return {
    now: local(now, offsetHours).at,
    timeZone: VIETNAM,
    eventStarts: events.map((event) => local(event, offsetHours).at),
  };
}

const wakeAt = (now: string): string => clock(planBedtime(input(now, [])).wake);

/** The mockup's settings: up at 7:00, an hour to get ready. */
function planEarly(
  bedtimeInput: BedtimeInput,
  overrides: Partial<BedtimeOptions> = {},
): BedtimePlan {
  const mockup = { normalWakeMinute: 420, preparationMinutes: 60 };
  return planBedtime(bedtimeInput, { ...mockup, ...overrides });
}

describe("planBedtime", () => {
  it.each([
    ["no event", [], "2026-12-25T10:00", "2026-12-25T02:45"],
    ["an event at 8:00", ["2026-12-25T08:00"], "2026-12-25T07:30", "2026-12-25T00:15"],
    ["an event at 10:30", ["2026-12-25T10:30"], "2026-12-25T10:00", "2026-12-25T02:45"],
  ])("defaults to waking at 10:00 with 30 minutes to get ready: %s", (_, events, wake, bed) => {
    const plan = planBedtime(input("2026-12-24T21:00", events));
    expect(clock(plan.wake)).toBe(wake);
    expect(clock(plan.bedtime)).toBe(bed);
  });

  it("moves the start of a new day along with the normal wake time", () => {
    expect(wakeAt("2026-12-25T06:59")).toBe("2026-12-25T10:00");
    expect(wakeAt("2026-12-25T07:00")).toBe("2026-12-26T10:00");
  });
});

describe("planBedtime with the mockup settings", () => {
  it("matches the mockup: event 8:00, wake 7:00, bed 23:45", () => {
    const plan = planEarly(input("2026-12-24T21:00", ["2026-12-25T10:00", "2026-12-25T08:00"]));
    expect(clock(plan.wake)).toBe("2026-12-25T07:00");
    expect(clock(plan.bedtime)).toBe("2026-12-24T23:45");
    expect(plan).toMatchObject({ bedtimePassed: false, beforeDawn: false, possibleMinutes: 435 });
  });

  it("uses the normal wake time with no event tomorrow", () => {
    const plan = planEarly(input("2026-12-24T21:00", ["2026-12-24T22:00", "2026-12-26T06:00"]));
    expect(plan).toMatchObject({ firstEvent: null, wakeSetBy: "normal-wake-time" });
    expect(clock(plan.wake)).toBe("2026-12-25T07:00");
  });

  it("keeps the normal wake time when the first event is later", () => {
    const plan = planEarly(input("2026-12-24T21:00", ["2026-12-25T14:00"]));
    expect(plan.wakeSetBy).toBe("normal-wake-time");
    expect(clock(plan.wake)).toBe("2026-12-25T07:00");
    expect(plan.firstEvent && clock(plan.firstEvent)).toBe("2026-12-25T14:00");
  });

  it("flags an event before dawn and says how much sleep still fits", () => {
    const plan = planEarly(input("2026-12-24T21:00", ["2026-12-25T04:00"]));
    expect(clock(plan.wake)).toBe("2026-12-25T03:00");
    expect(clock(plan.bedtime)).toBe("2026-12-24T19:45");
    expect(plan).toMatchObject({
      wakeSetBy: "event",
      beforeDawn: true,
      bedtimePassed: true,
      possibleMinutes: 360,
    });
  });

  it("never reports negative sleep when preparation should already have started", () => {
    const plan = planEarly(input("2026-12-25T00:10", ["2026-12-25T00:30"]));
    expect(plan.possibleMinutes).toBe(0);
  });

  it("plans the night in progress after midnight and the next one after 4:00", () => {
    const events = ["2026-12-25T07:30", "2026-12-26T07:00"];
    expect(clock(planEarly(input("2026-12-25T00:30", events)).wake)).toBe("2026-12-25T06:30");
    expect(clock(planEarly(input("2026-12-25T03:59", events)).wake)).toBe("2026-12-25T06:30");
    expect(clock(planEarly(input("2026-12-25T04:00", events)).wake)).toBe("2026-12-26T06:00");
  });

  it("reads tomorrow in the zone the user is in", () => {
    const now = Date.parse("2026-12-24T20:00:00Z");
    const eventStarts = [Date.parse("2026-12-25T14:00:00Z")];
    const plan = planEarly({ now, timeZone: "America/New_York", eventStarts });
    expect(clock(plan.wake)).toBe("2026-12-25T07:00");
    expect(plan.wake.offsetMinutes).toBe(-300);
  });

  it.each([
    ["spring", "2026-03-28T20:00:00Z", "2026-03-28T22:45"],
    ["autumn", "2026-10-24T19:00:00Z", "2026-10-25T00:45"],
  ])("keeps the full target when clocks change in %s", (_, now, bedtime) => {
    const plan = planEarly({ now: Date.parse(now), timeZone: "Europe/Paris", eventStarts: [] });
    expect(clock(plan.wake).slice(11)).toBe("07:00");
    expect(clock(plan.bedtime)).toBe(bedtime);
    expect((plan.wake.at - plan.bedtime.at) / MINUTE_MS).toBe(435);
  });

  it("moves a wake time that the spring change skips to just after it", () => {
    const now = Date.parse("2026-03-28T20:00:00Z");
    const plan = planEarly(
      { now, timeZone: "Europe/Paris", eventStarts: [] },
      { normalWakeMinute: 150 },
    );
    expect(clock(plan.wake)).toBe("2026-03-29T03:30");
  });

  it("ignores unusable events and refuses bad settings", () => {
    const base = input("2026-12-24T21:00", []);
    expect(planEarly({ ...base, eventStarts: [Number.NaN] }).firstEvent).toBeNull();
    expect(() => planEarly({ ...base, timeZone: "Nowhere/City" })).toThrow(RangeError);
    expect(() => planEarly(base, { preparationMinutes: -5 })).toThrow(/preparationMinutes/);
  });
});
