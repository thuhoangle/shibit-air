import { expect, test } from "vitest";
import { visibleBlocks } from "#app/derive/blocks.ts";
import { DEFAULT_SETTINGS } from "#shared/settings.ts";

test("keeps the chosen order and leaves hidden blocks out", () => {
  const blockOrder = ["cycle", "diff", "work", "vitals", "move"] as const;
  expect(visibleBlocks({ blockOrder, hiddenBlocks: ["diff"] })).toEqual([
    "cycle",
    "work",
    "vitals",
    "move",
  ]);
  expect(visibleBlocks({ ...DEFAULT_SETTINGS, hiddenBlocks: DEFAULT_SETTINGS.blockOrder })).toEqual(
    [],
  );
});
