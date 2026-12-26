// @vitest-environment node
import { exportJWK, generateKeyPair } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { addCalendar, reconnectCalendar } from "#worker/calendar-store.ts";
import type { Config } from "#worker/config.ts";
import { NOTICES_CRON } from "#worker/notices.ts";
import {
  ANNA,
  GOOGLE_EVENTS,
  GOOGLE_FREE_BUSY,
  GOOGLE_TOKEN,
  callAs,
  captureLogs,
  createApp,
  runCron,
  snapshotOf,
  stubNetwork,
} from "#worker/test-helpers.ts";

const BUSY_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
const NAMES_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned.readonly";
const MARKER = "Invented marker name";
const NOW = Date.parse("2026-12-28T10:00:00+07:00");
const at = (clock: string, day = "28") => `2026-12-${day}T${clock}:00+07:00`;
const span = (from: string, to: string) => ({ start: at(from), end: at(to) });
const event = (from: string, to: string, summary: string | null = MARKER, more: object = {}) => ({
  ...(summary === null ? {} : { summary }),
  start: { dateTime: at(from) },
  end: { dateTime: at(to) },
  status: "confirmed",
  ...more,
});

let logs: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  logs = captureLogs();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type Google = {
  readonly busy?: readonly { readonly start: string; readonly end: string }[];
  readonly events?: (url: URL) => unknown;
  readonly scope?: string | undefined;
};

const stubGoogle = ({ busy = [span("09:00", "11:00")], events, ...rest }: Google = {}) => {
  const scope = "scope" in rest ? rest.scope : `${NAMES_SCOPE} ${BUSY_SCOPE}`;
  return stubNetwork({
    "https://web.push.apple.com": () => new Response(null, { status: 201 }),
    [GOOGLE_TOKEN]: () => ({ access_token: "access", scope }),
    [GOOGLE_FREE_BUSY]: () => ({ calendars: { primary: { busy } } }),
    [GOOGLE_EVENTS]: ({ url }) => events?.(url) ?? { items: [event("09:00", "11:00")] },
  });
};

async function connected(overrides: Partial<Config> = {}) {
  const app = createApp(overrides);
  await addCalendar(app.config, ANNA, "work", "token");
  return app;
}

const clock = (time: number) => new Date(time + 7 * 3_600_000).toISOString().slice(11, 16);

/** `09:00-11:00 name`, by the clock in Vietnam. */
async function namesIn(config: Config): Promise<string[]> {
  return (await snapshotOf(ANNA, config)).namedTimes.map(
    ({ start, end, titles }) => `${clock(start)}-${clock(end)} ${titles.join(", ")}`,
  );
}

test("asks for today's names, times and answers, and nothing else about an event", async () => {
  const { config } = await connected();
  const calls = stubGoogle();
  expect(await namesIn(config)).toEqual([`09:00-11:00 ${MARKER}`]);
  const [asked, ...others] = calls.filter(({ url }) => url.href.startsWith(GOOGLE_EVENTS));
  expect(others).toEqual([]);
  expect(asked?.url.pathname).toBe("/calendar/v3/calendars/primary/events");
  expect(Object.fromEntries(asked?.url.searchParams ?? [])).toEqual({
    singleEvents: "true",
    orderBy: "startTime",
    maxAttendees: "1",
    timeMin: "2026-12-27T17:00:00.000Z",
    timeMax: "2026-12-28T17:00:00.000Z",
    fields:
      "items(summary,start,end,status,transparency,attendees(self,responseStatus)),nextPageToken",
  });
  expect(calls).toHaveLength(3);
});

test.each([
  ["another date", "2026-12-28T03:00:00Z", "2026-12-27T05:00:00.000Z", "2026-12-28T05:00:00.000Z"],
  ["a 25-hour day", "2026-11-01T15:00:00Z", "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z"],
  ["a 23-hour day", "2026-03-08T15:00:00Z", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
])("takes the day from the person's own time zone: %s", async (_, now, timeMin, timeMax) => {
  vi.setSystemTime(Date.parse(now));
  const { config } = await connected();
  const calls = stubGoogle();
  await callAs(ANNA, config, "GET /api/snapshot?timeZone=America%2FNew_York");
  const query = calls.find(({ url }) => url.href.startsWith(GOOGLE_EVENTS))?.url.searchParams;
  expect([query?.get("timeMin"), query?.get("timeMax")]).toEqual([timeMin, timeMax]);
});

test("names are in the answer and never stored, logged or left in a cache", async () => {
  const { config, sqlite } = await connected();
  stubGoogle();
  const response = await callAs(ANNA, config, "GET /api/snapshot");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const snapshot = JSON.parse(await response.text());
  expect(JSON.stringify(snapshot.namedTimes)).toContain(MARKER);
  expect(JSON.stringify({ ...snapshot, namedTimes: [] })).not.toContain(MARKER);

  stubGoogle({ events: () => new Response(`{"items":[{"summary":"${MARKER}"`) });
  expect((await snapshotOf(ANNA, config)).calendars[0]?.connection.status).toBe("ok");
  expect(logs).toEqual(["event-names-unread SyntaxError"]);

  const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  expect(tables.length).toBeGreaterThan(5);
  const written = tables.map(({ name }) => sqlite.prepare(`SELECT * FROM "${name}"`).all());
  expect(JSON.stringify(written)).toContain(String(Date.parse(at("11:00"))));
  expect(JSON.stringify(written)).not.toContain(MARKER);
});

test("the timed jobs never ask for names, even when they send a notice", async () => {
  const pair = await generateKeyPair("ES256", { extractable: true });
  const PUSH_KEY = JSON.stringify(await exportJWK(pair.privateKey));
  const { config } = await connected({ PUSH_KEY });
  const phone = await generateKeyPair("ECDH-ES", { extractable: true });
  const { x = "", y = "" } = await exportJWK(phone.publicKey);
  const point = [Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")];
  const calls = stubGoogle({ busy: [span("20:00", "20:30")] });
  const body = {
    endpoint: "https://web.push.apple.com/phone",
    p256dh: Buffer.concat(point).toString("base64url"),
    auth: Buffer.alloc(16, 5).toString("base64url"),
    timeZone: "Asia/Ho_Chi_Minh",
    switches: { bedtime: true, body: true },
  };
  expect((await callAs(ANNA, config, "PUT /api/push", { body })).status).toBe(204);
  for (const time of ["20:02", "21:02", "22:02", "22:17", "22:32", "22:47", "23:02"]) {
    vi.setSystemTime(Date.parse(at(time)));
    // oxlint-disable-next-line no-await-in-loop -- the jobs run one after the other
    await runCron(config, Date.now(), "7 * * * *");
    // oxlint-disable-next-line no-await-in-loop -- the jobs run one after the other
    await runCron(config, Date.now(), NOTICES_CRON);
  }
  expect(calls.some(({ url }) => url.host === "web.push.apple.com")).toBe(true);
  expect(calls.some(({ url }) => url.href.startsWith(GOOGLE_EVENTS))).toBe(false);
});

test.each([
  ["were refused", `${BUSY_SCOPE}`, false],
  ["are allowed under a similar scope only", `${BUSY_SCOPE} ${NAMES_SCOPE}.other`, false],
  ["are not mentioned by Google", undefined, null],
])("shows busy times and asks for no names when they %s", async (_, scope, areNamesAllowed) => {
  const { config } = await connected();
  const calls = stubGoogle({ scope });
  const { calendars, busyTimes, namedTimes } = await snapshotOf(ANNA, config);
  expect(calendars).toMatchObject([{ areNamesAllowed, connection: { status: "ok" } }]);
  expect(busyTimes).toHaveLength(1);
  expect(namedTimes).toEqual([]);
  expect(calls.some(({ url }) => url.href.startsWith(GOOGLE_EVENTS))).toBe(false);
  expect(logs).toEqual([]);
});

test.each([
  ["a refusal", () => Response.json({ error: MARKER }, { status: 403 }), "CalendarError 403"],
  ["too many requests", () => Response.json({}, { status: 429 }), "CalendarError 429"],
  ["a broken connection", () => Promise.reject(new TypeError(MARKER)), "TypeError"],
])("keeps the calendar as it was after %s", async (_, events, logged) => {
  const { config } = await connected();
  stubGoogle({ events });
  const { calendars, busyTimes, namedTimes } = await snapshotOf(ANNA, config);
  expect(calendars).toMatchObject([
    { areNamesAllowed: null, connection: { status: "ok", lastSyncAt: NOW } },
  ]);
  expect([busyTimes.length, namedTimes.length]).toEqual([1, 0]);
  expect(logs).toEqual([`event-names-unread ${logged}`]);
});

test("names that never come hold the app up no longer than busy times may", async () => {
  const { config } = await connected();
  const asked = Promise.withResolvers<void>();
  stubGoogle({
    events: () => {
      asked.resolve();
      return new Promise<never>(() => {});
    },
  });
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout", "clearTimeout"] });
  const reading = snapshotOf(ANNA, config);
  await asked.promise;
  await vi.advanceTimersByTimeAsync(4000);
  const { calendars, busyTimes } = await reading;
  expect(calendars).toMatchObject([{ areNamesAllowed: null, connection: { status: "ok" } }]);
  expect(busyTimes).toHaveLength(1);
  expect(logs).toEqual(["event-names-unread CalendarError timeout"]);
});

test("names and busy times share one time limit when neither comes", async () => {
  const { config } = await connected();
  const asked = { names: Promise.withResolvers<void>(), busy: Promise.withResolvers<void>() };
  const hang = (kind: keyof typeof asked) => () => {
    asked[kind].resolve();
    return new Promise<never>(() => {});
  };
  stubNetwork({
    [GOOGLE_TOKEN]: () => ({ access_token: "access", scope: `${NAMES_SCOPE} ${BUSY_SCOPE}` }),
    [GOOGLE_FREE_BUSY]: hang("busy"),
    [GOOGLE_EVENTS]: hang("names"),
  });
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout", "clearTimeout"] });
  const reading = snapshotOf(ANNA, config);
  await Promise.all([asked.names.promise, asked.busy.promise]);
  await vi.advanceTimersByTimeAsync(4000);
  expect((await reading).calendars).toMatchObject([
    { areNamesAllowed: null, connection: { status: "failing" } },
  ]);
  expect(logs.toSorted()).toEqual([
    "calendar-read-failed CalendarError timeout",
    "event-names-unread CalendarError timeout",
  ]);
});

const reply = (self: boolean, responseStatus: string) => ({
  attendees: [{ self, responseStatus }],
});

test("leaves out events that take no time or were declined", async () => {
  const { config } = await connected();
  const items = [
    event("09:00", "10:00", "Free", { transparency: "transparent" }),
    event("09:00", "10:00", "Cancelled", { status: "cancelled" }),
    event("09:00", "10:00", "Declined", reply(true, "declined")),
    { summary: "All day", start: { date: "2026-12-28" }, end: { date: "2026-12-29" } },
    { summary: "Broken", start: { dateTime: "soon" }, end: { dateTime: at("10:00") } },
    { status: "confirmed" },
    event("09:00", "10:00", "Accepted", reply(true, "accepted")),
    event("10:00", "11:00", "Declined by a guest", reply(false, "declined")),
    event("13:00", "14:00", "Not busy then"),
  ];
  stubGoogle({ events: () => ({ items }) });
  expect(await namesIn(config)).toEqual([
    "09:00-10:00 Accepted",
    "10:00-11:00 Declined by a guest",
  ]);
});

test("shows a private event's name to its owner and does without a missing one", async () => {
  const { config } = await connected();
  const items = [
    event("09:00", "09:30", "Private", { visibility: "private" }),
    event("09:30", "10:00", null),
    event("10:00", "10:30", " \n\t "),
    event("10:30", "11:00", "  Two\nlines \u202Eand a mark "),
  ];
  stubGoogle({ events: () => ({ items }) });
  expect(await namesIn(config)).toEqual([
    "09:00-09:30 Private",
    "09:30-10:00 ",
    "10:00-10:30 ",
    "10:30-11:00 Two lines and a mark",
  ]);
});

test("shortens a very long name without splitting a character", async () => {
  const { config } = await connected();
  stubGoogle({ events: () => ({ items: [event("09:00", "11:00", "😀".repeat(500))] }) });
  const { namedTimes } = await snapshotOf(ANNA, config);
  expect(namedTimes[0]?.titles).toEqual([`${"😀".repeat(119)}…`]);
});

test("follows pages, but not without end", async () => {
  const { config } = await connected();
  const calls = stubGoogle({
    events: (url) => {
      const page = Number(url.searchParams.get("pageToken") ?? 0);
      const items = page === 1 ? [event("09:00", "11:00", "On the second page")] : [];
      return { items, nextPageToken: String(page + 1) };
    },
  });
  expect(await namesIn(config)).toEqual(["09:00-11:00 On the second page"]);
  expect(calls.filter(({ url }) => url.href.startsWith(GOOGLE_EVENTS))).toHaveLength(3);
});

test("neither asks a calendar that is off nor keeps names that arrive after it", async () => {
  const { config } = await connected();
  stubGoogle();
  const id = (await snapshotOf(ANNA, config)).calendars[0]?.id;
  const switchOff = () =>
    callAs(ANNA, config, `PUT /api/calendars/${id}`, { body: { isOn: false } });
  stubGoogle({
    events: async () => {
      await switchOff();
      return { items: [event("09:00", "11:00")] };
    },
  });
  const expectNothing = async () =>
    expect(await snapshotOf(ANNA, config)).toMatchObject({
      calendars: [{ isOn: false, areNamesAllowed: null }],
      busyTimes: [],
      namedTimes: [],
    });
  await expectNothing();
  const calls = stubGoogle();
  await expectNothing();
  expect(calls).toEqual([]);
});

test("drops names of the old account when the calendar is reconnected during the read", async () => {
  const { config } = await connected();
  stubGoogle();
  const id = (await snapshotOf(ANNA, config)).calendars[0]?.id ?? "";
  const newAccount = {
    calendars: [{ areNamesAllowed: false }],
    busyTimes: [{ start: Date.parse(at("10:00")) }],
    namedTimes: [],
  };
  let during: unknown;
  stubGoogle({
    events: async () => {
      await reconnectCalendar(config, ANNA, id, "token of another account");
      stubGoogle({ scope: BUSY_SCOPE, busy: [span("10:00", "11:00")] });
      during = await snapshotOf(ANNA, config);
      return { items: [event("09:00", "11:00")] };
    },
  });
  const after = await snapshotOf(ANNA, config);
  expect(during).toMatchObject(newAccount);
  expect(after).toMatchObject({
    ...newAccount,
    calendars: [{ areNamesAllowed: null }],
  });
});
