import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { readLastNight } from "#app/derive/last-night.ts";
import { plainText } from "#app/derive/sentence.ts";
import { readSleepNight } from "#app/derive/sleep-night.ts";
import { createSample } from "#shared/sample.ts";
import type { NightDetail, Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const withChange = (change: Partial<Snapshot>) => readHealth({ ...sample, ...change }, 0);

const titles = (change: Partial<Snapshot>) => {
  const night = readLastNight(withChange(change));
  return night.status === "ok" ? night.differences.map(({ title }) => title) : night.status;
};
const pastDetails = (change: (detail: NightDetail, index: number) => Partial<NightDetail>) =>
  sample.nightDetails.map((detail, index) =>
    detail.date === TODAY ? detail : { ...detail, ...change(detail, index) },
  );

test("does not claim a habit from nights without stages", () => {
  const unknown = { stages: null, stageMinutes: null, longestAwake: null };
  expect(titles({ nightDetails: pastDetails(() => unknown) })).not.toContain("Tỉnh 8\u00a0phút");
  const mostlyUnknown = pastDetails((_, index) => (index < 17 ? unknown : {}));
  expect(titles({ nightDetails: mostlyUnknown })).not.toContain("Tỉnh 8\u00a0phút");
});

test("counts a measured night without a waking as unbroken", () => {
  const nightDetails = pastDetails(() => ({ longestAwake: null }));
  expect(titles({ nightDetails })).toContain("Tỉnh 8\u00a0phút");
});

test("needs as many recent nights as the sleep screen after a break", () => {
  const sleep = sample.sleep.filter(
    ({ id }) => id < "mau-2026-11-20" || id.startsWith(`mau-${TODAY}`) || id > "mau-2026-12-22~",
  );
  const health = withChange({ sleep });
  expect(readLastNight(health)).toEqual({ status: "not-enough-data", have: 2, need: 14 });
  const night = readSleepNight(health);
  expect("joined" in night && plainText(night.joined.sentence)).toContain("Thêm 12 đêm nữa");
});

test("leaves unfinished nights out of the usual", () => {
  const sleep = sample.sleep
    .slice(-18)
    .map((night, index) => (index < 4 ? { ...night, processed: false } : night));
  expect(readLastNight(withChange({ sleep }))).toEqual({
    status: "not-enough-data",
    have: 12,
    need: 14,
  });
});
