import { type CSSProperties, useEffect, useLayoutEffect, useRef } from "react";
import type { WorkSlot } from "#app/derive/work.ts";
import { Marker } from "#app/ui/marker.tsx";
import { isMotionReduced, tween } from "#app/ui/tween.ts";

/** Where the row has to scroll to so that `slot` is as near its middle as it can be. */
function middleOf(row: HTMLElement, slot: HTMLElement): number {
  const [view, box] = [row.getBoundingClientRect(), slot.getBoundingClientRect()];
  const middle = row.scrollLeft + box.left - view.left - (view.width - box.width) / 2;
  return Math.max(0, Math.min(middle, row.scrollWidth - row.clientWidth));
}

/** Brings the chosen slot to the middle of the row, at once the first time. */
function useCentred(place: number) {
  const row = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);
  useLayoutEffect(() => {
    const box = row.current;
    const chosen = box?.querySelectorAll("button")[place];
    if (!box || !chosen) return undefined;
    const from = box.scrollLeft;
    const to = middleOf(box, chosen);
    const isInstant = isFirst.current || isMotionReduced();
    isFirst.current = false;
    if (isInstant) {
      box.scrollLeft = to;
      return undefined;
    }
    return tween((share) => {
      box.scrollLeft = from + (to - from) * share;
    });
  }, [place]);
  useEffect(() => {
    let width = row.current?.clientWidth;
    const follow = () => {
      const box = row.current;
      const chosen = box?.querySelectorAll("button")[place];
      // Safari also resizes the window when its toolbar hides, which leaves the row as it is.
      if (!box || !chosen || box.clientWidth === width) return;
      width = box.clientWidth;
      box.scrollLeft = middleOf(box, chosen);
    };
    window.addEventListener("resize", follow);
    return () => window.removeEventListener("resize", follow);
  }, [place]);
  return row;
}

type Props = {
  readonly slots: readonly WorkSlot[];
  readonly selected: WorkSlot;
  readonly onPick: (id: string) => void;
};

export function SlotRow({ slots, selected, onPick }: Props) {
  const place = slots.indexOf(selected);
  const row = useCentred(place);
  return (
    <div className="slot-row" ref={row}>
      <div
        className={`slots choices ${selected.kind ?? ""}`}
        style={{ "--count": slots.length } as CSSProperties}
      >
        {slots.map((slot) => (
          <button
            key={slot.id}
            type="button"
            className={slot.kind ?? undefined}
            aria-label={slot.label}
            aria-pressed={slot === selected}
            onClick={() => onPick(slot.id)}
          >
            {slot.name}
          </button>
        ))}
        <Marker column={place} labels={slots.map(({ name }) => name)} />
      </div>
    </div>
  );
}
