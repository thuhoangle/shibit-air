import { useState } from "react";
import type { Pill, PillIcon, Sentence, SentencePart } from "#app/derive/sentence.ts";
import { Link } from "#app/ui/link.tsx";

const PILL_ART: Record<PillIcon, React.ReactNode> = {
  sleep: (
    <svg aria-hidden="true" width="42" height="22" viewBox="0 0 42 22" fill="currentColor">
      <rect x="0" y="3" width="17" height="16" rx="4" />
      <rect x="19" y="3" width="13" height="16" rx="4" />
      <rect x="34" y="3" width="8" height="16" rx="4" />
    </svg>
  ),
  heart: (
    <svg aria-hidden="true" className="line-art" width="26" height="22" viewBox="0 0 26 22">
      <path d="M2 14C6 14 6 9 10 9S14 13 18 13S20 4 24 4" />
    </svg>
  ),
  hrv: (
    <svg aria-hidden="true" className="line-art" width="26" height="22" viewBox="0 0 26 22">
      <circle cx="4" cy="6" r="1.5" />
      <circle cx="13" cy="9" r="1.5" />
      <circle cx="22" cy="17" r="1.5" />
    </svg>
  ),
  cycle: (
    <svg aria-hidden="true" className="line-art" width="22" height="22" viewBox="0 0 22 22">
      <circle cx="11" cy="11" r="8" strokeDasharray="0.1 6.18" />
    </svg>
  ),
};

function PillView({ pill, tone, icon, to, search }: Pill) {
  const content = (
    <>
      {icon && PILL_ART[icon]}
      {pill}
    </>
  );
  const className = `pill pill-${tone}`;
  return to ? (
    <Link to={to} search={search} className={className}>
      {content}
    </Link>
  ) : (
    <span className={className}>{content}</span>
  );
}

function PartView({ part }: { readonly part: SentencePart }) {
  if (typeof part === "string") return part;
  if ("strong" in part) return <span className="strong">{part.strong}</span>;
  if ("pill" in part) return <PillView {...part} />;
  return (
    <Link to={part.to} className="sentence-link">
      {part.link}
    </Link>
  );
}

type Props = {
  readonly sentence: Sentence;
  /** Lines to reserve, so the content below stays still when the wording changes. */
  readonly lines?: number;
  readonly live?: boolean;
};

function Parts({ sentence }: { readonly sentence: Sentence }) {
  return sentence.map((part, index) => (
    // oxlint-disable-next-line react/no-array-index-key -- a part is identified by its place
    <PartView key={index} part={part} />
  ));
}

/** The sentence without its values: the same words around other numbers are the same wording. */
const wordingOf = (sentence: Sentence) =>
  sentence.map((part) => (typeof part === "string" ? part : "·")).join("");

type Turn = { readonly shown: Sentence; readonly left: Sentence | null; readonly count: number };

/** Remembers the sentence that new wording replaced, to fade the two over each other. */
function useTurn(sentence: Sentence): Turn {
  const [turn, setTurn] = useState<Turn>({ shown: sentence, left: null, count: 0 });
  if (turn.shown === sentence) return turn;
  const isNew = wordingOf(turn.shown) !== wordingOf(sentence);
  const next = isNew
    ? { shown: sentence, left: turn.shown, count: turn.count + 1 }
    : { ...turn, shown: sentence };
  setTurn(next);
  return next;
}

export function SentenceView({ sentence, lines = 0, live = false }: Props) {
  const { left, count } = useTurn(sentence);
  return (
    <div className="sentence-turn">
      <p
        className="sentence"
        style={{ minHeight: `${lines * 51}px` }}
        data-turn={count === 0 ? undefined : count % 2}
        aria-live={live ? "polite" : undefined}
      >
        <Parts sentence={sentence} />
      </p>
      {left && (
        <p key={count} className="sentence leaving" aria-hidden="true" inert>
          <Parts sentence={left} />
        </p>
      )}
    </div>
  );
}
