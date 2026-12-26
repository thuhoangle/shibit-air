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

const isPill = (part?: SentencePart): part is Pill => typeof part === "object" && "pill" in part;

/** The comma or full stop that opens a part, or nothing. */
const markOf = (part?: SentencePart) =>
  typeof part === "string" ? (/^[.,]/.exec(part)?.[0] ?? "") : "";

type PartProps = {
  readonly part: SentencePart;
  readonly before: SentencePart | undefined;
  readonly after: SentencePart | undefined;
};

function PartView({ part, before, after }: PartProps) {
  if (typeof part === "string") return isPill(before) ? part.slice(markOf(part).length) : part;
  if ("strong" in part) return <span className="strong">{part.strong}</span>;
  if ("pill" in part) {
    const mark = markOf(after);
    if (!mark) return <PillView {...part} />;
    return (
      <span className="pill-end">
        <PillView {...part} />
        {mark}
      </span>
    );
  }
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
  const parts = sentence.filter((part) => part !== "");
  return parts.map((part, index) => (
    // oxlint-disable-next-line react/no-array-index-key -- a part is identified by its place
    <PartView key={index} part={part} before={parts[index - 1]} after={parts[index + 1]} />
  ));
}

/** The sentence without its values: the same words around other numbers are the same wording. */
const wordingOf = (sentence: Sentence) =>
  sentence.map((part) => (typeof part === "string" ? part : "·")).join("");

type Face = { readonly id: number; readonly sentence: Sentence };

/** The sentence now on top, and the ones it replaced until they have faded. */
function useFaces(sentence: Sentence) {
  const [faces, setFaces] = useState<readonly Face[]>([{ id: 0, sentence }]);
  const [last] = faces.slice(-1);
  let current = faces;
  if (last && last.sentence !== sentence) {
    const isNew = wordingOf(last.sentence) !== wordingOf(sentence);
    current = isNew
      ? [...faces.slice(-2), { id: last.id + 1, sentence }]
      : [...faces.slice(0, -1), { ...last, sentence }];
    setFaces(current);
  }
  return { faces: current, dropFaded: () => setFaces((all) => all.slice(-1)) };
}

export function SentenceView({ sentence, lines = 0, live = false }: Props) {
  const { faces, dropFaded } = useFaces(sentence);
  const shown = faces.at(-1)?.id;
  return (
    <div className="sentence-turn" aria-live={live ? "polite" : undefined}>
      {faces.map((face) => {
        const isShown = face.id === shown;
        const isLater = face.id > 0;
        return (
          <p
            key={face.id}
            className={`sentence${isLater ? " later" : ""}${isShown ? "" : " leaving"}`}
            style={{ minHeight: `${lines * 51}px` }}
            aria-hidden={!isShown}
            inert={!isShown}
            onTransitionEnd={isShown ? dropFaded : undefined}
          >
            <Parts sentence={face.sentence} />
          </p>
        );
      })}
    </div>
  );
}
