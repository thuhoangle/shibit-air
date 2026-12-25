// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { SleepSession } from "tinh-toan";
import { afterEach, expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { LastNightBlock } from "#app/screens/today/last-night-block.tsx";
import { createSample } from "#shared/sample.ts";
import type { NightDetail } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const SAME = "Đêm qua giống mọi đêm của bạn.";
const UNKNOWN = "Chưa đủ số để so đêm qua với mọi đêm.";
const sample = createSample();
const pastNights = sample.sleep.filter(({ id }) => !id.startsWith(`mau-${TODAY}`));
const at = (clock: string, date = TODAY) => ({
  at: Date.parse(`${date}T${clock}:00+07:00`),
  offsetMinutes: 420,
});
const usualNight: SleepSession = {
  id: "last",
  start: at("23:28", "2026-12-24"),
  end: at("06:30"),
  minutesAsleep: 413,
  processed: true,
};

function show(night: Partial<SleepSession>, detail: Partial<NightDetail> | null = {}) {
  const nightDetails = sample.nightDetails.flatMap((entry) => {
    if (entry.date !== TODAY) return [entry];
    const usual = { ...entry, longestAwake: null, lowestHeartRateAt: at("03:30") };
    return detail ? [{ ...usual, ...detail }] : [];
  });
  const sleep = [...pastNights, { ...usualNight, ...night }];
  render(<LastNightBlock health={readHealth({ ...sample, sleep, nightDetails }, 0)} />);
}

afterEach(cleanup);

test("calls a night the same when everything was measured and near the usual", () => {
  show({});
  expect(screen.getByText(SAME)).toBeDefined();
});

test("shows a much shorter or longer night as a difference", () => {
  show({ end: at("02:35"), minutesAsleep: 180 });
  expect(screen.queryByText(SAME)).toBeNull();
  expect(screen.getByText("Ngủ 3 giờ")).toBeDefined();
  expect(screen.getByText("2:35")).toBeDefined();
  expect(screen.getByText(/^Thường 6 giờ 5\d phút$/)).toBeDefined();
  cleanup();
  show({ end: at("09:30"), minutesAsleep: 590 });
  expect(screen.getByText("Ngủ 9 giờ 50 phút")).toBeDefined();
});

test.each<[string, Partial<SleepSession>, Partial<NightDetail> | null]>([
  ["of unknown length", { minutesAsleep: null }, {}],
  ["without details", {}, null],
  ["without stages", {}, { stages: null, stageMinutes: null }],
  ["without a slowest heart rate", {}, { lowestHeartRateAt: null }],
  ["still being processed", { processed: false }, {}],
])("does not call a night %s the same", (_, night, detail) => {
  show(night, detail);
  expect(screen.queryByText(SAME)).toBeNull();
  expect(screen.getByText(UNKNOWN)).toBeDefined();
});
