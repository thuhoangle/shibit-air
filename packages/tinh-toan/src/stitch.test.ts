import { describe, expect, it } from "vitest";
import { stitchNights } from "./stitch.ts";
import { local, session } from "./test-helpers.ts";

describe("stitchNights", () => {
  it("returns nothing for no sessions", () => {
    expect(stitchNights([])).toEqual({ nights: [], otherSleeps: [], duplicates: [] });
  });

  it("merges a night split by a wake-up, in any input order, and keeps the originals", () => {
    const first = session(local("2026-12-23T23:00"), local("2026-12-24T02:00"), {
      minutesAsleep: 170,
    });
    const second = session(local("2026-12-24T03:15"), local("2026-12-24T07:00"), {
      minutesAsleep: 200,
    });
    const { nights, otherSleeps } = stitchNights([second, first]);
    expect(otherSleeps).toEqual([]);
    expect(nights).toHaveLength(1);
    expect(nights[0]).toMatchObject({
      date: "2026-12-24",
      start: first.start,
      end: second.end,
      minutesAsleep: 370,
      gapMinutes: 75,
    });
    expect(nights[0]?.segments).toEqual([first, second]);
  });

  it("merges three parts of one night", () => {
    const { nights } = stitchNights([
      session(local("2026-12-23T22:00"), local("2026-12-23T23:30")),
      session(local("2026-12-24T01:00"), local("2026-12-24T03:00")),
      session(local("2026-12-24T04:30"), local("2026-12-24T07:00")),
    ]);
    expect(nights[0]).toMatchObject({ minutesAsleep: 360, gapMinutes: 180 });
  });

  it("merges at exactly the maximum gap and not one minute beyond", () => {
    const first = session(local("2026-12-23T22:00"), local("2026-12-24T01:00"));
    const atLimit = session(local("2026-12-24T03:00"), local("2026-12-24T07:00"));
    const beyond = session(local("2026-12-24T03:01"), local("2026-12-24T07:00"));
    expect(stitchNights([first, atLimit]).nights[0]?.segments).toHaveLength(2);
    expect(stitchNights([first, beyond]).nights[0]?.segments).toHaveLength(1);
    expect(stitchNights([first, beyond], { maxGapMinutes: 121 }).nights[0]?.segments).toHaveLength(
      2,
    );
  });

  it("keeps the longest of two unmerged night sleeps that end on the same date", () => {
    const short = session(local("2026-12-23T23:30"), local("2026-12-24T01:00"));
    const long = session(local("2026-12-24T04:00"), local("2026-12-24T08:00"));
    const { nights, otherSleeps } = stitchNights([short, long]);
    expect(nights.map((night) => night.start)).toEqual([long.start]);
    expect(otherSleeps.map((sleep) => sleep.start)).toEqual([short.start]);
  });

  it("keeps naps and evening dozes apart from the night", () => {
    const { nights, otherSleeps } = stitchNights([
      session(local("2026-12-23T23:00"), local("2026-12-24T11:30")),
      session(local("2026-12-24T13:00"), local("2026-12-24T13:40")),
      session(local("2026-12-24T20:15"), local("2026-12-24T20:50")),
    ]);
    expect(nights).toHaveLength(1);
    expect(nights[0]?.segments).toHaveLength(1);
    expect(otherSleeps).toHaveLength(2);
  });

  it("does not merge a short evening doze into the night that follows", () => {
    const bed = session(local("2026-12-24T22:30"), local("2026-12-25T06:30"));
    const doze = session(local("2026-12-24T20:15"), local("2026-12-24T20:50"));
    const { nights, otherSleeps } = stitchNights([doze, bed]);
    expect(nights[0]).toMatchObject({ start: bed.start, minutesAsleep: 480 });
    expect(otherSleeps.map((sleep) => sleep.start)).toEqual([doze.start]);
    const anHour = session(local("2026-12-24T20:15"), local("2026-12-24T21:15"));
    expect(stitchNights([anHour, bed]).nights[0]?.segments).toHaveLength(2);
  });

  it("merges going back to sleep before noon but not from noon", () => {
    const night = session(local("2026-12-24T02:45"), local("2026-12-24T10:15"));
    const before = session(local("2026-12-24T11:59"), local("2026-12-24T12:45"));
    const from = session(local("2026-12-24T12:00"), local("2026-12-24T12:45"));
    expect(stitchNights([night, before]).nights[0]?.segments).toHaveLength(2);
    expect(stitchNights([night, from]).nights[0]?.segments).toHaveLength(1);
  });

  it("does not report a lone nap or evening doze as a night", () => {
    const nap = session(local("2026-12-24T13:00"), local("2026-12-24T14:00"));
    const doze = session(local("2026-12-24T20:15"), local("2026-12-24T20:50"));
    expect(stitchNights([nap, doze]).nights).toEqual([]);
  });

  it("still counts a very short night", () => {
    const night = session(local("2026-12-24T03:00"), local("2026-12-24T05:00"));
    expect(stitchNights([night]).nights[0]?.date).toBe("2026-12-24");
  });

  it("accepts a long daytime sleep as a night while jet-lagged", () => {
    const daytime = session(local("2026-12-24T10:00", 1), local("2026-12-24T16:00", 1));
    expect(stitchNights([daytime]).nights).toHaveLength(1);
  });

  it("dates a night by the local time where the user woke up", () => {
    const flight = session(local("2026-12-23T23:00", 7), local("2026-12-23T23:30", -5));
    expect(flight.minutesAsleep).toBe(750);
    expect(stitchNights([flight]).nights[0]?.date).toBe("2026-12-23");
  });

  it("measures real elapsed time across a daylight-saving change", () => {
    const first = session(local("2026-03-28T23:00", 1), local("2026-03-29T01:30", 1));
    const second = session(local("2026-03-29T04:00", 2), local("2026-03-29T08:00", 2));
    expect(stitchNights([first, second]).nights[0]?.gapMinutes).toBe(90);
  });

  it("counts a repeated or contained session once", () => {
    const full = session(local("2026-12-23T23:00"), local("2026-12-24T07:00"));
    const inside = session(local("2026-12-24T00:00"), local("2026-12-24T02:00"));
    const { nights, duplicates } = stitchNights([full, inside, { ...full }]);
    expect(nights[0]?.minutesAsleep).toBe(480);
    expect(duplicates).toHaveLength(2);
  });

  it("counts a slight overlap once", () => {
    const first = session(local("2026-12-23T23:00"), local("2026-12-24T03:00"));
    const second = session(local("2026-12-24T02:50"), local("2026-12-24T07:00"));
    expect(stitchNights([first, second]).nights[0]).toMatchObject({
      minutesAsleep: 480,
      gapMinutes: 0,
    });
  });

  it("marks unfinished processing and leaves unknown sleep time unknown", () => {
    const first = session(local("2026-12-23T23:00"), local("2026-12-24T03:00"), {
      processed: false,
    });
    const second = session(local("2026-12-24T04:10"), local("2026-12-24T07:00"), {
      minutesAsleep: null,
    });
    expect(stitchNights([first, second]).nights[0]).toMatchObject({
      provisional: true,
      minutesAsleep: null,
    });
  });

  it("refuses an invalid gap", () => {
    expect(() => stitchNights([], { maxGapMinutes: Number.NaN })).toThrow(/maxGapMinutes/);
  });

  it("keeps the copy with a known length when two copies cover the same time", () => {
    const [start, end] = [local("2026-12-23T23:00"), local("2026-12-24T07:00")];
    const unfinished = session(start, end, { minutesAsleep: null, processed: false });
    const finished = session(start, end, { minutesAsleep: 430, processed: true });
    for (const copies of [
      [unfinished, finished],
      [finished, unfinished],
    ]) {
      const { nights, duplicates } = stitchNights(copies);
      expect(nights[0]).toMatchObject({ minutesAsleep: 430, provisional: false });
      expect(duplicates).toEqual([unfinished]);
    }
  });
});
