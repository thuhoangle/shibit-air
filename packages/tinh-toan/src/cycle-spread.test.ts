import { expect, test } from "vitest";
import { readCycleSpread } from "./cycle-spread.ts";

test("a gap of 7 days is regular and 8 is not", () => {
  expect(readCycleSpread([25, 28, 32])).toEqual({
    status: "regular",
    lengths: [25, 28, 32],
    shortest: 25,
    longest: 32,
  });
  expect(readCycleSpread([25, 28, 33]).status).toBe("irregular");
});

test("looks at the latest six cycles only", () => {
  expect(readCycleSpread([45, 28, 28, 29, 28, 28, 28]).status).toBe("regular");
  expect(readCycleSpread([45, 28, 28, 29, 28, 28])).toMatchObject({
    status: "irregular",
    longest: 45,
  });
});

test("needs three cycles", () => {
  expect(readCycleSpread([24, 41])).toEqual({ status: "not-enough-data", have: 2, need: 3 });
  expect(readCycleSpread([])).toEqual({ status: "not-enough-data", have: 0, need: 3 });
});

test("refuses limits that cannot compare anything", () => {
  expect(() => readCycleSpread([28, 28], { minimumCycles: 1 })).toThrow(RangeError);
  expect(() => readCycleSpread([28, 28, 28], { recentCycles: 2 })).toThrow(RangeError);
});
