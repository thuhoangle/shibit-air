import { useState } from "react";

type Place = { readonly column: number; readonly row: number };
type Spot = { readonly place: Place; readonly isShown: boolean; readonly slides: boolean };

type Props = {
  /** Null when nothing is chosen. */
  readonly column: number | null;
  readonly row?: number;
  /** The names of all choices, when the highlight shows them in another colour. */
  readonly labels?: readonly string[];
  readonly columns?: number;
};

const FIRST: Place = { column: 0, row: 0 };

/** Slides only between two choices: a choice made from nothing appears where it is. */
function useSpot(column: number | null, row: number): Spot {
  const [spot, setSpot] = useState<Spot>({
    place: column === null ? FIRST : { column, row },
    isShown: column !== null,
    slides: false,
  });
  const { place, isShown } = spot;
  if (column === null ? !isShown : isShown && place.column === column && place.row === row) {
    return spot;
  }
  const next =
    column === null
      ? { ...spot, isShown: false }
      : { place: { column, row }, isShown: true, slides: isShown };
  setSpot(next);
  return next;
}

const shift = ({ column, row }: Place, sign: 1 | -1) =>
  [column, row].map((steps) => `calc(${sign * steps} * (100% + var(--gap, 0px)))`).join(" ");

/** The one highlight of a row of choices. The row is a grid of equal cells with class `choices`. */
export function Marker({ column, row = 0, labels, columns = labels?.length ?? 1 }: Props) {
  const { place, isShown, slides } = useSpot(column, row);
  return (
    <span
      aria-hidden="true"
      className={slides ? "marker slides" : "marker"}
      style={{
        opacity: isShown ? 1 : 0,
        translate: shift(place, 1),
      }}
    >
      {labels && (
        // Moves against the highlight, so each name stays over its own choice.
        <span
          className="marker-labels"
          style={{ gridTemplateColumns: `repeat(${columns}, 100%)`, translate: shift(place, -1) }}
        >
          {labels.map((label, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- two choices can share a name
            <span key={index}>{label}</span>
          ))}
        </span>
      )}
    </span>
  );
}
