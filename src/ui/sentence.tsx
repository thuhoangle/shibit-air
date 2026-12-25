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

export function SentenceView({ sentence, lines = 0, live = false }: Props) {
  return (
    <p
      className="sentence"
      style={{ minHeight: `${lines * 51}px` }}
      aria-live={live ? "polite" : undefined}
    >
      {sentence.map((part, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- a part is identified by its place
        <PartView key={index} part={part} />
      ))}
    </p>
  );
}
