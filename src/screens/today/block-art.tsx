import type { ReactNode } from "react";
import type { Block } from "#shared/settings.ts";

function Art({ children }: { readonly children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      width="84"
      height="44"
      viewBox="0 0 84 44"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function MessageArt() {
  return (
    <Art>
      <path d="M8 11H26M66 11H78M8 27H20M58 27H76" stroke="#a9acc9" strokeWidth="5" />
      <path d="M38 11H54M32 27H46" stroke="#4147b8" strokeWidth="10" />
    </Art>
  );
}

export const BLOCK_ART: Record<Block, ReactNode> = {
  work: (
    <Art>
      <path d="M12 40A30 30 0 0 1 72 40" stroke="#ffffff" strokeWidth="7" />
      <path d="M57 14A30 30 0 0 1 68 25" stroke="#12305c" strokeWidth="7" strokeLinecap="butt" />
      <circle cx="46" cy="10.5" r="5" fill="#ffffff" stroke="#7fb0ea" strokeWidth="2.5" />
    </Art>
  ),
  diff: (
    <Art>
      <g stroke="#ffffff" strokeWidth="5">
        <path d="M6 10h14M6 22h14M6 34h14" />
        <path d="M32 10h44M32 22h30M32 34h38" strokeOpacity="0.45" />
      </g>
    </Art>
  ),
  vitals: (
    <Art>
      <path d="M4 28C10 28 10 18 16 18S22 26 28 26S33 12 38 12" stroke="#e03e52" strokeWidth="3" />
      <g fill="#7048e8">
        <circle cx="50" cy="16" r="2.5" />
        <circle cx="57" cy="24" r="2.5" />
        <circle cx="64" cy="13" r="2.5" />
        <circle cx="71" cy="21" r="2.5" />
        <circle cx="78" cy="31" r="3" />
      </g>
    </Art>
  ),
  move: (
    <Art>
      <g fill="#97dba7">
        <circle cx="10" cy="22" r="6" />
        <circle cx="26" cy="22" r="8.5" />
        <circle cx="42" cy="22" r="7" />
        <circle cx="56" cy="22" r="3.5" />
      </g>
      <circle cx="71" cy="22" r="7" fill="#177a43" />
    </Art>
  ),
  cycle: (
    <Art>
      <path d="M4 26C18 34 28 34 38 33S50 9 62 9S74 16 80 24" stroke="#d93078" strokeWidth="5" />
      <circle cx="57" cy="11" r="5" fill="#ffffff" stroke="#0e0e10" strokeWidth="2.5" />
    </Art>
  ),
};
