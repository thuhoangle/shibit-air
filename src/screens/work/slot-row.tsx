import { type CSSProperties, useLayoutEffect, useRef } from "react";
import type { WorkSlot } from "#app/derive/work.ts";
import { Marker } from "#app/ui/marker.tsx";
import { isMotionReduced, tween } from "#app/ui/tween.ts";

/** Brings the chosen slot to the middle of the row, at once the first time. */
function useCentred(place: number) {
  const row = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);
  useLayoutEffect(() => {
    const box = row.current;
    const chosen = box?.querySelectorAll("button")[place];
    if (!box || !chosen) return undefined;
    const [view, slot] = [box.getBoundingClientRect(), chosen.getBoundingClientRect()];
    const from = box.scrollLeft;
    const middle = from + slot.left - view.left - (view.width - slot.width) / 2;
    const to = Math.max(0, Math.min(middle, box.scrollWidth - box.clientWidth));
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
