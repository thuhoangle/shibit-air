import type { Block, Settings } from "#shared/settings.ts";

type Layout = Pick<Settings, "blockOrder" | "hiddenBlocks">;

export function visibleBlocks({ blockOrder, hiddenBlocks }: Layout): Block[] {
  return blockOrder.filter((block) => !hiddenBlocks.includes(block));
}
