import type { ReactNode } from "react";

type Props = {
  readonly children: ReactNode;
  /** Every other wording this place can show. */
  readonly others: readonly ReactNode[];
};

/** Takes the room of its largest wording, so swapping between them moves nothing around it. */
export function Roomy({ children, others }: Props) {
  return (
    <span className="roomy">
      <span>{children}</span>
      {others.map((other, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- the hidden copies have no identity
        <span key={index} className="sizer" aria-hidden="true">
          {other}
        </span>
      ))}
    </span>
  );
}
