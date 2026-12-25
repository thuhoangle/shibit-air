import "#app/styles/today-arrange.css";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { BLOCK_NAMES, hideBlock, moveBlock, showBlock, visibleBlocks } from "#app/derive/blocks.ts";
import { BLOCK_ART, MessageArt } from "#app/screens/today/block-art.tsx";
import { DownIcon, HandleIcon, HideIcon, ShowIcon, UpIcon } from "#app/ui/icons.tsx";
import { BLOCKS, type Block, type Settings } from "#shared/settings.ts";

const ROW_STEP = 74;
const ROW_GAP = 10;

type Drag = {
  readonly block: Block;
  readonly pointerId: number;
  readonly startY: number;
  readonly from: number;
  readonly order: readonly Block[];
};

const heldAt = (offset: number) => `translateY(${offset}px) scale(1.03)`;

type RowProps = {
  readonly block: Block;
  readonly index: number;
  readonly count: number;
  readonly offset: number;
  readonly isHeld: boolean;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
  readonly onMove: (to: number) => void;
  readonly onHide: () => void;
  readonly onGrab: (event: PointerEvent<HTMLElement>) => void;
};

function Row({ block, index, count, offset, isHeld, isOpen, ...on }: RowProps) {
  const name = BLOCK_NAMES[block];
  return (
    <li
      className={`arrange-row row-${block} ${isHeld ? "held" : ""}`}
      style={{ transform: isHeld ? heldAt(offset) : `translateY(${offset}px)` }}
    >
      <span className="handle" aria-hidden="true" onPointerDown={on.onGrab}>
        <HandleIcon size={20} weight={2.4} />
      </span>
      <button
        type="button"
        className="row-name"
        aria-expanded={isOpen}
        aria-label={`${name}, vị trí ${index + 1} trên ${count}`}
        onClick={on.onToggle}
      >
        {name}
      </button>
      {isOpen ? (
        <span className="row-arrows">
          <button
            type="button"
            aria-label={`Đưa ${name} lên`}
            aria-disabled={index === 0}
            onClick={() => on.onMove(index - 1)}
          >
            <UpIcon size={20} weight={2.4} />
          </button>
          <button
            type="button"
            aria-label={`Đưa ${name} xuống`}
            aria-disabled={index === count - 1}
            onClick={() => on.onMove(index + 1)}
          >
            <DownIcon size={20} weight={2.4} />
          </button>
        </span>
      ) : (
        BLOCK_ART[block]
      )}
      <button type="button" className="row-hide" aria-label={`Ẩn ${name}`} onClick={on.onHide}>
        <span>
          <HideIcon size={16} weight={2.4} />
        </span>
      </button>
    </li>
  );
}

type SheetProps = {
  readonly settings: Settings;
  readonly onSave: (change: Partial<Settings>) => void;
  readonly onClose: () => void;
};

const isSameOrder = (a: readonly Block[], b: readonly Block[]) =>
  a.every((block, index) => block === b[index]);

function useArranging({ settings, onSave }: Omit<SheetProps, "onClose">) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const heldRow = useRef<HTMLElement>(null);
  const layout = { ...settings, blockOrder: drag?.order ?? settings.blockOrder };
  const visible = visibleBlocks(layout);
  const last = visible.length - 1;

  const grab = (block: Block) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || drag) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    heldRow.current = event.currentTarget.closest("li");
    setDrag({
      block,
      pointerId: event.pointerId,
      startY: event.clientY,
      from: visible.indexOf(block),
      order: settings.blockOrder,
    });
  };
  /** Moves the held row itself, so only a new order costs a render. */
  const follow = (event: PointerEvent): readonly Block[] | null => {
    if (drag?.pointerId !== event.pointerId) return null;
    const wanted = drag.from * ROW_STEP + event.clientY - drag.startY;
    const offset = Math.max(0, Math.min(last * ROW_STEP, wanted));
    if (heldRow.current) heldRow.current.style.transform = heldAt(offset);
    const order = moveBlock(layout, drag.block, Math.round(offset / ROW_STEP));
    if (!isSameOrder(order, drag.order)) setDrag({ ...drag, order });
    return order;
  };
  const drop = (event: PointerEvent) => {
    const order = follow(event);
    if (!order) return;
    if (!isSameOrder(order, settings.blockOrder)) onSave({ blockOrder: order });
    setDrag(null);
  };
  const cancel = (event: PointerEvent) => {
    if (drag?.pointerId === event.pointerId) setDrag(null);
  };
  const move = (block: Block, to: number) => {
    if (to >= 0 && to <= last) onSave({ blockOrder: moveBlock(settings, block, to) });
  };
  return { drag, visible, grab, follow, drop, cancel, move };
}

export function ArrangeSheet({ settings, onSave, onClose }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<Block | null>(null);
  const { drag, visible, grab, follow, drop, cancel, move } = useArranging({ settings, onSave });
  const hidden = settings.blockOrder.filter((block) => settings.hiddenBlocks.includes(block));

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="arrange-title" onClose={onClose}>
      <header className="sheet-head">
        <div>
          <h2 id="arrange-title">Sửa Hôm nay</h2>
          <p>Kéo để đổi chỗ, hoặc chạm một phần</p>
        </div>
        <button type="button" className="sheet-done" onClick={() => dialog.current?.close()}>
          Xong
        </button>
      </header>
      <div className="sheet-body">
        <div className="arrange-stage">
          <div className="arrange-message">
            <span>
              <strong>Lời nhắn</strong>
              <span>Luôn ở trên cùng</span>
            </span>
            <MessageArt />
          </div>
          <ul
            className="arrange-rows"
            style={{ height: Math.max(0, visible.length * ROW_STEP - ROW_GAP) }}
            onPointerMove={follow}
            onPointerUp={drop}
            onPointerCancel={cancel}
          >
            {BLOCKS.filter((block) => visible.includes(block)).map((block) => {
              const index = visible.indexOf(block);
              const isHeld = drag?.block === block;
              return (
                <Row
                  key={block}
                  block={block}
                  index={index}
                  count={visible.length}
                  offset={(isHeld ? drag.from : index) * ROW_STEP}
                  isHeld={isHeld}
                  isOpen={open === block}
                  onToggle={() => setOpen(open === block ? null : block)}
                  onMove={(to) => move(block, to)}
                  onHide={() => onSave({ hiddenBlocks: hideBlock(settings, block) })}
                  onGrab={grab(block)}
                />
              );
            })}
          </ul>
        </div>
        {hidden.length > 0 && (
          <div className="arrange-hidden">
            <p>
              <strong>Đang ẩn.</strong> Chạm để hiện lại.
            </p>
            <div>
              {hidden.map((block) => (
                <button
                  key={block}
                  type="button"
                  aria-label={`Hiện lại ${BLOCK_NAMES[block]}`}
                  onClick={() => onSave({ hiddenBlocks: showBlock(settings, block) })}
                >
                  <ShowIcon size={16} weight={2.4} />
                  {BLOCK_NAMES[block]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
