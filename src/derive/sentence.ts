import type { Path } from "#app/ui/router.ts";

export type PillIcon = "sleep" | "heart" | "hrv" | "cycle";
export type PillTone = "sleep" | "heart" | "hrv" | "cycle" | "move" | "screen";

export type Pill = {
  readonly pill: string;
  readonly tone: PillTone;
  readonly icon?: PillIcon;
  readonly to?: Path;
  readonly search?: string;
};

/** Plain text is drawn muted, and a new line in it breaks the line; `strong` text and pills carry the point of the sentence. */
export type SentencePart =
  | string
  | { readonly strong: string }
  | { readonly link: string; readonly to: Path }
  | Pill;
export type Sentence = readonly SentencePart[];

export function plainText(sentence: Sentence): string {
  return sentence
    .map((part) => {
      if (typeof part === "string") return part;
      if ("strong" in part) return part.strong;
      return "link" in part ? part.link : part.pill;
    })
    .join("")
    .replaceAll("\n", " ");
}
