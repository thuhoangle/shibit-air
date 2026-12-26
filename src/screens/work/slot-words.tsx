import { useCallback, useState } from "react";
import { KIND_NAMES, type WorkSlot } from "#app/derive/work.ts";

/** Whether the lines of `text` run out before its words do, followed as the room changes. */
function followCut(text: HTMLElement, onChange: (isCut: boolean) => void): () => void {
  const measure = () => onChange(text.scrollHeight > text.clientHeight);
  measure();
  window.addEventListener("resize", measure);
  // Another font changes where lines break but not the size of the box. jsdom has no fonts.
  const fonts = "fonts" in document ? document.fonts : null;
  fonts?.addEventListener("loadingdone", measure);
  return () => {
    window.removeEventListener("resize", measure);
    fonts?.removeEventListener("loadingdone", measure);
  };
}

/** A name that does not fit in two lines can be opened in place. */
function SlotTitle({ title }: { readonly title: string }) {
  const [isCut, setCut] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const watch = useCallback(
    (text: HTMLElement | null) => (text ? followCut(text, setCut) : undefined),
    [],
  );
  // An open name is never cut, so it is not measured until it closes.
  const words = isOpen ? (
    <span>{title}</span>
  ) : (
    <span className="two-lines" ref={watch}>
      {title}
    </span>
  );
  if (!isCut) return <span className="slot-title">{words}</span>;
  return (
    <button
      type="button"
      className="slot-title"
      aria-expanded={isOpen}
      onClick={() => setOpen(!isOpen)}
    >
      {words}
    </button>
  );
}

type FaceProps = {
  readonly slot: WorkSlot;
  readonly isShown: boolean;
  readonly sleepNote: string | null;
};

function SlotFace({ slot: { kind, title }, isShown, sleepNote }: FaceProps) {
  if (!kind) return sleepNote;
  return (
    <span className="slot-event">
      <span className={`kind-dot ${kind}`} />
      {/* The key closes the name when the choice changes, and measures a new name afresh. */}
      {title && <SlotTitle key={`${isShown} ${title}`} title={title} />}
      <span className="slot-kind">{KIND_NAMES[kind]}</span>
    </span>
  );
}

type Props = {
  readonly slots: readonly WorkSlot[];
  readonly selected: WorkSlot;
  readonly sleepNote: string | null;
};

/** What the chosen slot is about, in the same room whichever slot is chosen. */
export function SlotWords({ slots, selected, sleepNote }: Props) {
  return (
    <div className="slot-words faces">
      {slots.map((slot) => (
        <div key={slot.id} aria-hidden={slot !== selected}>
          <SlotFace slot={slot} isShown={slot === selected} sleepNote={sleepNote} />
        </div>
      ))}
    </div>
  );
}
