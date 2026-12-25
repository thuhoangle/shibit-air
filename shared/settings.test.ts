import { expect, test } from "vitest";
import { DEFAULT_SETTINGS, clampSetting, parseSettings } from "#shared/settings.ts";

test("accepts the defaults", () => {
  expect(parseSettings(structuredClone(DEFAULT_SETTINGS))).toEqual(DEFAULT_SETTINGS);
});

test.each([
  ["a target that is too short", { targetMinutes: 60 }],
  ["a target written as text", { targetMinutes: "435" }],
  ["a missing block", { blockOrder: ["work", "diff"] }],
  ["a repeated block", { blockOrder: ["work", "work", "vitals", "move", "cycle"] }],
  ["an unknown alert", { alerts: { ...DEFAULT_SETTINGS.alerts, other: true } }],
  ["an unknown field", { userId: "someone" }],
])("refuses %s", (_, change) => {
  expect(parseSettings({ ...DEFAULT_SETTINGS, ...change })).toBeNull();
});

test("keeps a dragged value on the step and inside the limits", () => {
  expect(clampSetting("targetMinutes", 441)).toBe(435);
  expect(clampSetting("targetMinutes", 9999)).toBe(600);
  expect(clampSetting("preparationMinutes", -4)).toBe(0);
});

test("starts a new person at a 7:00 wake time", () => {
  expect(DEFAULT_SETTINGS.normalWakeMinute).toBe(420);
});
