import type { TokenResponse } from "google-health/token.ts";
import { localDate } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { createZone } from "tinh-toan/zone.ts";
import { CalendarError, withDeadline } from "#worker/calendar-request.ts";
import { EVENT_NAMES_SCOPE, grantedScopes, logFailure } from "#worker/google-access.ts";
import type { NamedEvent } from "#worker/name-stretch.ts";

const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
/** Nothing else about an event may be asked for: no place, description, link or guest. */
const FIELDS =
  "items(summary,start,end,status,transparency,attendees(self,responseStatus)),nextPageToken";
/** Keeps one app opening well under the 50 requests a Worker may send on the free plan. */
const MAX_PAGES = 3;
const MAX_NAME_LENGTH = 120;

type EventTime = { readonly dateTime?: string };
type GoogleEvent = {
  readonly summary?: string;
  readonly start?: EventTime;
  readonly end?: EventTime;
  readonly status?: string;
  readonly transparency?: string;
  readonly attendees?: readonly { readonly self?: boolean; readonly responseStatus?: string }[];
};
type EventPage = { readonly items?: readonly GoogleEvent[]; readonly nextPageToken?: string };

export type Day = { readonly start: number; readonly end: number };

/** Held in memory for one answer only. Never store or log what is in here. */
export type EventNames = {
  /** Null when that is not known: not asked, or no usable answer came. */
  readonly areAllowed: boolean | null;
  readonly events: readonly NamedEvent[];
};

export const UNKNOWN_NAMES: EventNames = { areAllowed: null, events: [] };

export function dayAt(now: number, timeZone: string): Day {
  const zone = createZone(timeZone);
  const today = localDate(zone.stampAt(now));
  return { start: zone.instantOf(today, 0), end: zone.instantOf(addDays(today, 1), 0) };
}

/** Line breaks and direction marks in a name could disturb the text around it. */
function cleanName(summary = ""): string | null {
  const text = summary
    .replaceAll(/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/gu, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
  const letters = [...text];
  if (letters.length <= MAX_NAME_LENGTH) return text || null;
  return `${letters
    .slice(0, MAX_NAME_LENGTH - 1)
    .join("")
    .trimEnd()}…`;
}

/** Without a `transparency` an event counts as busy. */
const takesTime = ({ status, transparency, attendees = [] }: GoogleEvent): boolean =>
  status !== "cancelled" &&
  transparency !== "transparent" &&
  !attendees.some(({ self, responseStatus }) => self === true && responseStatus === "declined");

/** All-day events have a date and no time, so they are left out. */
function toNamedEvent({ summary, start, end }: GoogleEvent): NamedEvent[] {
  const from = Date.parse(start?.dateTime ?? "");
  const to = Date.parse(end?.dateTime ?? "");
  return to > from ? [{ start: from, end: to, title: cleanName(summary) }] : [];
}

async function readPage(url: string, accessToken: string, signal: AbortSignal): Promise<EventPage> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });
  if (!response.ok) throw new CalendarError(String(response.status));
  return (await response.json()) as EventPage;
}

async function listEvents(
  accessToken: string,
  { start, end }: Day,
  signal: AbortSignal,
): Promise<NamedEvent[]> {
  const query = new URLSearchParams({
    singleEvents: "true",
    orderBy: "startTime",
    maxAttendees: "1",
    timeMin: new Date(start).toISOString(),
    timeMax: new Date(end).toISOString(),
    fields: FIELDS,
  });
  const events: NamedEvent[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    // oxlint-disable-next-line no-await-in-loop -- each page names the one after it
    const { items = [], nextPageToken } = await readPage(
      `${EVENTS_URL}?${query}`,
      accessToken,
      signal,
    );
    events.push(...items.filter(takesTime).flatMap(toNamedEvent));
    if (!nextPageToken) break;
    query.set("pageToken", nextPageToken);
  }
  return events;
}

/** Never throws: without names the app still has every busy time. */
export async function readEventNames(
  access: Promise<TokenResponse>,
  day: Day,
): Promise<EventNames> {
  try {
    return await withDeadline(async (signal) => {
      // The read of the busy times reports a refused token.
      const token = await access.catch(() => null);
      if (token?.scope === undefined) return UNKNOWN_NAMES;
      if (!grantedScopes(token).has(EVENT_NAMES_SCOPE)) return { areAllowed: false, events: [] };
      return { areAllowed: true, events: await listEvents(token.access_token, day, signal) };
    });
  } catch (error) {
    logFailure("event-names-unread", error);
    return UNKNOWN_NAMES;
  }
}
