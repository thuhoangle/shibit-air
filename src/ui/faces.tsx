import type { ReactNode } from "react";

type Props = {
  /** Every version this place can show. */
  readonly items: readonly ReactNode[];
  readonly shown: number;
};

/** Takes the room of its largest version and fades between them, so nothing around it moves. */
export function Faces({ items, shown }: Props) {
  return (
    <span className="faces">
      {items.map((item, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- a version is identified by its place
        <span key={index} aria-hidden={index !== shown}>
          {item}
        </span>
      ))}
    </span>
  );
}
