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

/** Plain text is drawn muted; `strong` text and pills carry the point of the sentence. */
export type SentencePart = string | { readonly strong: string } | Pill;
export type Sentence = readonly SentencePart[];

export function plainText(sentence: Sentence): string {
  return sentence
    .map((part) => {
      if (typeof part === "string") return part;
      return "strong" in part ? part.strong : part.pill;
    })
    .join("");
}
