import { BLOCKS, type Block, type Settings } from "#shared/settings.ts";

export const BLOCK_NAMES: Readonly<Record<Block, string>> = {
  work: "Công việc",
  diff: "Khác mọi ngày",
  vitals: "Tim nghỉ và HRV",
  move: "Vận động",
  cycle: "Chu kỳ",
};

type Layout = Pick<Settings, "blockOrder" | "hiddenBlocks">;

export function visibleBlocks({ blockOrder, hiddenBlocks }: Layout): Block[] {
  return blockOrder.filter((block) => !hiddenBlocks.includes(block));
}

/** Moves a block among the visible ones; hidden blocks keep their own place in the order. */
export function moveBlock(layout: Layout, block: Block, to: number): Block[] {
  const visible = visibleBlocks(layout).filter((other) => other !== block);
  visible.splice(to, 0, block);
  return layout.blockOrder.map((place) =>
    layout.hiddenBlocks.includes(place) ? place : (visible.shift() ?? place),
  );
}

export function hideBlock({ hiddenBlocks }: Layout, block: Block): Block[] {
  return BLOCKS.filter((other) => other === block || hiddenBlocks.includes(other));
}

export function showBlock({ hiddenBlocks }: Layout, block: Block): Block[] {
  return hiddenBlocks.filter((other) => other !== block);
}
