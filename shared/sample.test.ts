import {
  compareToUsual,
  earlySignal,
  planBedtime,
  sleepBalance,
  stitchNights,
  usualRange,
} from "tinh-toan";
import { createZone } from "tinh-toan/zone.ts";
import { expect, test } from "vitest";
import { createSample } from "#shared/sample.ts";

const sample = createSample();
const TODAY = "2026-12-25";
const now = createZone(sample.timeZone).stampAt(sample.sampleNow ?? 0);

test("gives the usual ranges drawn in the mockups", () => {
  const hrv = usualRange("hrv", sample.daily.hrv, TODAY);
  const resting = usualRange("restingHeartRate", sample.daily.restingHeartRate, TODAY);
  if (hrv.status !== "ok" || resting.status !== "ok") throw new Error("no range");
  expect([Math.round(hrv.low), Math.round(hrv.high)]).toEqual([42, 52]);
  expect([Math.ceil(resting.low), Math.floor(resting.high)]).toEqual([55, 60]);
});

test("puts both heart measures outside usual today and on 18/12, as the mockup says", () => {
  const flagged = ["2026-12-18", TODAY].map((date) => earlySignal(sample.daily, date).status);
  expect(flagged).toEqual(["different-from-usual", "different-from-usual"]);
  const between = compareToUsual("hrv", sample.daily.hrv, "2026-12-24");
  expect(between).toMatchObject({ position: "within" });
});

test("owes 7\u00a0giờ 24\u00a0phút over 14 nights once small differences are ignored", () => {
  const balance = sleepBalance(stitchNights(sample.sleep), now);
  expect(balance).toMatchObject({ status: "ok", balanceMinutes: -444, missingDates: [] });
});

test("sets tonight's bedtime by the 8:00 event, not by the usual wake time", () => {
  const { settings, busyTimes, timeZone } = sample;
  const eventStarts = busyTimes.map((time) => time.start);
  const plan = planBedtime({ now: now.at, timeZone, eventStarts }, settings);
  expect(plan.wakeSetBy).toBe("event");
  expect(plan.bedtime.at).toBe(Date.parse("2026-12-26T00:15:00+07:00"));
});
