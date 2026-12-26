import type { NamedTime } from "#shared/snapshot.ts";
import type { BusyStretch } from "#worker/calendar-store.ts";

export type NamedEvent = {
  readonly start: number;
  readonly end: number;
  /** Null when the event has no name. */
  readonly title: string | null;
};

export type Piece = Omit<NamedTime, "sourceId">;

const titlesOf = (events: readonly NamedEvent[]): string[] => [
  ...new Set(events.flatMap(({ title }) => title ?? [])),
];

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
    const running = inside.filter((event) => event.start <= from && event.end >= to);
    const titles = titlesOf(running);
    const starters = running.filter((event) => event.start === from);
    const goesOn = from > start && running.length > 0 && starters.length === 0;
    const starting = from === start ? titles : titlesOf(starters);
    pieces.push({ start: from, end: to, titles, starting: goesOn ? null : starting });
    from = to;
  }
  return pieces;
}
