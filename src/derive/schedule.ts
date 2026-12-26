import { type LocalDate, localDate } from "tinh-toan";
import { DAY_MINUTES, MINUTE_MS } from "tinh-toan/time.ts";
import type { Health } from "#app/derive/health.ts";
import { CALENDAR_DAYS_AHEAD } from "#shared/calendar-window.ts";
import type { CalendarLabel, CalendarSource, NamedTime, Snapshot } from "#shared/snapshot.ts";

const WHOLE_DAY_MS = 20 * 3_600_000;

export type Span = { readonly start: number; readonly end: number };

export type CalendarEvent = Span & {
  readonly kind: CalendarLabel;
  /** Empty when the calendar gave no name; more than one when overlapping events were joined. */
  readonly titles: readonly string[];
  /** The names that start with it: empty without a name, null when it only goes on. */
  readonly starting: readonly string[] | null;
};

export type Schedule = {
  readonly status: "not-connected" | "all-off" | "ok";
  /** Busy times of every calendar that is on, oldest first, with overlaps merged. */
  readonly busy: readonly Span[];
  /** The same times apart by kind, without overlaps: personal time gives way to work. */
  readonly events: readonly CalendarEvent[];
  /** `events` with today's cut into single ones where names are known. Only for showing. */
  readonly named: readonly CalendarEvent[];
  /** False when no work calendar was ever read, so having no meetings is not known either. */
  readonly knowsMeetings: boolean;
  /** Calendars that are on but could not be read last time. */
  readonly problems: readonly CalendarSource[];
  /** The first date some calendar was not read to the end of; null when none was ever read. */
  readonly unreadFrom: LocalDate | null;
};

type Clock = Pick<Health, "zone">;

/** Null when the calendar was never read. */
export function unreadFrom({ connection }: CalendarSource, { zone }: Clock): LocalDate | null {
  if (connection.status === "blocked" || connection.lastSyncAt === null) return null;
  const readUntil = connection.lastSyncAt + CALENDAR_DAYS_AHEAD * DAY_MINUTES * MINUTE_MS;
  return localDate(zone.stampAt(readUntil));
}

/** Kinds with a calendar that is on but was never read, so its events are missing on every day. */
export function neverRead({ problems }: Schedule, clock: Clock): ReadonlySet<CalendarLabel> {
  const sources = problems.filter((source) => unreadFrom(source, clock) === null);
  return new Set(sources.map(({ label }) => label));
}

/** Whether the calendars can answer for the whole of `date`. */
export const isCovered = (schedule: Schedule, date: LocalDate): boolean =>
  schedule.unreadFrom !== null && date < schedule.unreadFrom;

/** Null when the calendars can answer for the whole of `date`. */
export function scheduleGap(
  schedule: Schedule,
  date: LocalDate,
): "not-connected" | "all-off" | "unreadable" | null {
  if (schedule.status !== "ok") return schedule.status;
  return isCovered(schedule, date) ? null : "unreadable";
}

/** Overlapping times become one; back-to-back times stay apart. */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const merged: Span[] = [];
  for (const { start, end } of spans.toSorted((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && start < last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, end) };
    } else merged.push({ start, end });
  }
  return merged;
}

const overlap = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;
const unique = (names: readonly string[]): string[] => [...new Set(names)];

/** Overlapping events of one kind become one that keeps every name. */
function joinOverlaps(events: readonly CalendarEvent[]): CalendarEvent[] {
  const joined: CalendarEvent[] = [];
  for (const event of events.toSorted((a, b) => a.start - b.start)) {
    const last = joined.at(-1);
    if (last && event.start < last.end) {
      const titles = unique([...last.titles, ...event.titles]);
      const end = Math.max(last.end, event.end);
      joined[joined.length - 1] = { ...last, end, titles };
    } else joined.push(event);
  }
  return joined;
}

/** Cuts joined events wherever one of them starts or ends. The time they cover stays the same. */
function cutApart(joined: CalendarEvent, events: readonly CalendarEvent[]): CalendarEvent[] {
  const parts = events.filter((event) => overlap(event, joined));
  const edges = [...new Set(parts.flatMap(({ start, end }) => [start, end]))].toSorted(
    (a, b) => a - b,
  );
  return edges.slice(1).map((end, index) => {
    const start = edges[index] ?? end;
    const running = parts.filter((event) => overlap(event, { start, end }));
    const starters = running.filter((event) => event.start === start && event.starting !== null);
    return {
      ...joined,
      start,
      end,
      titles: unique(running.flatMap(({ titles }) => titles)),
      starting:
        starters.length > 0 ? unique(starters.flatMap(({ starting }) => starting ?? [])) : null,
    };
  });
}

/** What is left of an event outside the time that `taken` covers. Only the first part starts. */
function cutOut(event: CalendarEvent, taken: readonly Span[]): CalendarEvent[] {
  const left: Span[] = [];
  let from = event.start;
  for (const { start, end } of taken) {
    if (end <= from || start >= event.end) continue;
    if (start > from) left.push({ start: from, end: start });
    from = end;
  }
  if (from < event.end) left.push({ start: from, end: event.end });
  return left.map((span, index) => ({
    ...event,
    ...span,
    starting: index === 0 ? event.starting : null,
  }));
}

/** Overlaps are joined, except where names are known: those stay cut into single events. */
function readEvents(
  times: readonly NamedTime[],
  sources: readonly CalendarSource[],
  namedTimes: readonly NamedTime[] = [],
): CalendarEvent[] {
  const readKind = (kind: CalendarLabel, taken: readonly Span[]) => {
    const ids = new Set(sources.filter(({ label }) => label === kind).map(({ id }) => id));
    const events = times
      .filter(({ sourceId }) => ids.has(sourceId))
      .map(({ start, end, titles, starting }) => ({ start, end, kind, titles, starting }))
      .flatMap((event) => cutOut(event, taken));
    const names = namedTimes.filter(({ sourceId }) => ids.has(sourceId));
    return joinOverlaps(events).flatMap((joined) =>
      names.some((time) => overlap(time, joined))
        ? cutApart(joined, events)
        : [{ ...joined, starting: joined.titles }],
    );
  };
  const work = readKind("work", []);
  return [...work, ...readKind("personal", work)].toSorted((a, b) => a.start - b.start);
}

type Sources = Clock & {
  readonly snapshot: Pick<Snapshot, "calendars" | "busyTimes"> &
    Partial<Pick<Snapshot, "namedTimes">>;
};

/** The named pieces of a stretch, or the stretch itself when it has none. */
function cutByName(time: NamedTime, namedTimes: readonly NamedTime[]): readonly NamedTime[] {
  const pieces = namedTimes.filter(
    ({ sourceId, start, end }) =>
      sourceId === time.sourceId && start >= time.start && end <= time.end,
  );
  return pieces.length > 0 ? pieces : [time];
}

export function readSchedule({ snapshot, zone }: Sources): Schedule {
  const { calendars, busyTimes, namedTimes = [] } = snapshot;
  const active = calendars.filter(({ isOn }) => isOn);
  if (active.length === 0) {
    const status = calendars.length === 0 ? "not-connected" : "all-off";
    return {
      status,
      busy: [],
      events: [],
      named: [],
      knowsMeetings: false,
      problems: [],
      unreadFrom: null,
    };
  }
  const timed = busyTimes.filter(
    ({ sourceId, start, end }) =>
      active.some(({ id }) => id === sourceId) &&
      end > start &&
      // Whole days, such as leave, are neither a meeting nor a reason to wake up early. They need not
      // start at midnight here: the calendar's time zone is unknown and may differ from the phone's.
      end - start < WHOLE_DAY_MS,
  );
  const whole = timed.map(({ title, ...time }) => {
    const titles = title ? [title] : [];
    return { ...time, titles, starting: titles };
  });
  const limits = active.flatMap((source) => unreadFrom(source, { zone }) ?? []);
  return {
    status: "ok",
    busy: mergeSpans(timed),
    events: readEvents(whole, active),
    named: readEvents(
      whole.flatMap((time) => cutByName(time, namedTimes)),
      active,
      namedTimes,
    ),
    knowsMeetings: active.some(
      (source) => source.label === "work" && unreadFrom(source, { zone }) !== null,
    ),
    problems: active.filter(({ connection }) => connection.status !== "ok"),
    unreadFrom: limits.toSorted()[0] ?? null,
  };
}
