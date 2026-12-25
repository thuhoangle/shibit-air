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

const shiftedBy = (offset: number) => `0px ${offset}px`;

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
      style={{ translate: shiftedBy(offset) }}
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
  // Another device can hide the held row, and then no finger is left to end the drag.
  if (drag && settings.hiddenBlocks.includes(drag.block)) setDrag(null);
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
    if (heldRow.current) heldRow.current.style.translate = shiftedBy(offset);
    const order = moveBlock(layout, drag.block, Math.round(offset / ROW_STEP));
    if (!isSameOrder(order, drag.order)) setDrag({ ...drag, order });
    return order;
  };
  /** Back to the place React last wrote, or it would skip a row that ends where it began. */
  const letGo = ({ from }: Drag) => {
    if (heldRow.current) heldRow.current.style.translate = shiftedBy(from * ROW_STEP);
    setDrag(null);
  };
  const drop = (event: PointerEvent) => {
    const order = follow(event);
    if (!order || !drag) return;
    if (!isSameOrder(order, settings.blockOrder)) onSave({ blockOrder: order });
    letGo(drag);
  };
  const cancel = (event: PointerEvent) => {
    if (drag?.pointerId === event.pointerId) letGo(drag);
  };
  const move = (block: Block, to: number) => {
    if (to >= 0 && to <= last) onSave({ blockOrder: moveBlock(settings, block, to) });
  };
  return { drag, visible, grab, follow, drop, cancel, move };
}

function useSheet() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const sheet = dialog.current;
    if (!isLeaving || !sheet) return;
    const wayOut = sheet.getAnimations().map(({ finished }) => finished);
    void Promise.allSettled(wayOut).then(() => sheet.close());
  }, [isLeaving]);
  return { dialog, isLeaving, leave: () => setIsLeaving(true) };
}

export function ArrangeSheet({ settings, onSave, onClose }: SheetProps) {
  const { dialog, isLeaving, leave } = useSheet();
  const [open, setOpen] = useState<Block | null>(null);
  const { drag, visible, grab, follow, drop, cancel, move } = useArranging({ settings, onSave });
  const hidden = settings.blockOrder.filter((block) => settings.hiddenBlocks.includes(block));

  return (
    <dialog
      ref={dialog}
      className={isLeaving ? "sheet leaving" : "sheet"}
      aria-labelledby="arrange-title"
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onClose={onClose}
    >
      <header className="sheet-head">
        <div>
          <h2 id="arrange-title">Sửa Hôm nay</h2>
          <p>Kéo để đổi chỗ, hoặc chạm một phần</p>
        </div>
        <button type="button" className="sheet-done" onClick={leave}>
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
