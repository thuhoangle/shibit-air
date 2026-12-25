import { expect, test } from "vitest";
import { hideBlock, moveBlock, showBlock, visibleBlocks } from "#app/derive/blocks.ts";
import { DEFAULT_SETTINGS } from "#shared/settings.ts";

const hiddenDiff = { ...DEFAULT_SETTINGS, hiddenBlocks: ["diff"] as const };

test("moves among visible blocks and leaves a hidden one where it was", () => {
  const blockOrder = moveBlock(hiddenDiff, "cycle", 0);
  expect(blockOrder).toEqual(["cycle", "diff", "work", "vitals", "move"]);
  expect(visibleBlocks({ ...hiddenDiff, blockOrder })).toEqual(["cycle", "work", "vitals", "move"]);
});

test("moving to its own place changes nothing", () => {
  expect(moveBlock(hiddenDiff, "vitals", 1)).toEqual(DEFAULT_SETTINGS.blockOrder);
});

test("hides once and shows again", () => {
  expect(hideBlock(hiddenDiff, "diff")).toEqual(["diff"]);
  expect(hideBlock(hiddenDiff, "cycle")).toEqual(["diff", "cycle"]);
  expect(showBlock(hiddenDiff, "diff")).toEqual([]);
});
