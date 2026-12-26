import type { BusyStretch } from "#worker/calendar-store.ts";

export type NamedEvent = {
  readonly start: number;
  readonly end: number;
  /** Null when the event has no name. */
  readonly title: string | null;
};

export type Piece = Omit<NamedEvent, "title"> & { readonly titles: readonly string[] };

function titlesAt(events: readonly NamedEvent[], from: number, to: number): string[] {
  const titles = events
    .filter(({ start, end }) => start <= from && end >= to)
    .flatMap(({ title }) => title ?? []);
  return [...new Set(titles)];
}

/**
 * Cuts a busy stretch wherever an event starts or ends inside it. The pieces cover exactly the
 * stretch, in time order; there are none when no event falls in it.
 */
export function nameStretch(
  [start, end]: BusyStretch,
  events: readonly NamedEvent[],
): readonly Piece[] {
  const inside = events.filter((event) => event.start < end && event.end > start);
  if (inside.length === 0) return [];
  const cuts = new Set(inside.flatMap((event) => [event.start, event.end]));
  const edges = [...cuts].filter((at) => at > start && at < end).toSorted((a, b) => a - b);
  const pieces: Piece[] = [];
  let from = start;
  for (const to of [...edges, end]) {
    pieces.push({ start: from, end: to, titles: titlesAt(inside, from, to) });
    from = to;
  }
  return pieces;
}
