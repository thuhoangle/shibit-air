// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { addCalendar } from "#worker/calendar-store.ts";
import type { Config } from "#worker/config.ts";
import {
  ANNA,
  BINH,
  GOOGLE_FREE_BUSY,
  GOOGLE_TOKEN,
  type Outgoing,
  callAs,
  captureLogs,
  createApp,
  formOf,
  refused,
  snapshotOf,
  stubNetwork,
} from "#worker/test-helpers.ts";

const NOW = Date.parse("2026-12-26T01:00:00Z");
const MEETING = { start: "2026-12-28T02:00:00Z", end: "2026-12-28T03:30:00Z" };
const DENTIST = { start: "2026-12-27T10:00:00+07:00", end: "2026-12-27T11:00:00+07:00" };
const stretch = ({ start, end }: typeof MEETING) => ({
  start: Date.parse(start),
  end: Date.parse(end),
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

const answer = (...busy: (typeof MEETING)[]) => ({ calendars: { "anna@example.test": { busy } } });
type Answers = Readonly<Record<string, () => unknown>>;

/** Answers by refresh token; the access token repeats it. */
function stubGoogle(answers: Answers, tokens: Answers = {}): Outgoing[] {
  return stubNetwork({
    [GOOGLE_TOKEN]: (call) => {
      const token = formOf(call).get("refresh_token") ?? "";
      return tokens[token]?.() ?? { access_token: token };
    },
    [GOOGLE_FREE_BUSY]: ({ init }) => {
      const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      return answers[token]?.() ?? answer();
    },
  });
}

async function connectBoth(config: Config) {
  await addCalendar(config, ANNA, "personal", "token-personal");
  await addCalendar(config, ANNA, "work", "token-work");
  stubGoogle({ "token-personal": () => answer(DENTIST), "token-work": () => answer(MEETING) });
  const [personal, work] = (await snapshotOf(ANNA, config)).calendars;
  if (!personal || !work) throw new Error("Both calendars should be listed");
  return { personal, work };
}

const calendarPart = async (config: Config, email = ANNA) => {
  const { calendars, busyTimes } = await snapshotOf(email, config);
  return { calendars, busyTimes };
};

test("asks for busy times in the range the screens use and returns nothing else", async () => {
  const { config, sqlite } = createApp();
  await addCalendar(config, ANNA, "work", "token-work");
  const calls = stubGoogle({
    "token-work": () => ({
      calendars: { "anna@example.test": { busy: [{ ...MEETING, summary: "Secret plan" }] } },
    }),
  });
  const response = await callAs(ANNA, config, "GET /api/snapshot");
  const text = await response.text();
  const query = calls.find(({ url }) => url.href === GOOGLE_FREE_BUSY);
  expect(JSON.parse(String(query?.init?.body))).toEqual({
    timeMin: "2026-11-21T01:00:00.000Z",
    timeMax: "2027-01-09T01:00:00.000Z",
    items: [{ id: "primary" }],
  });
  const { calendars, busyTimes } = JSON.parse(text);
  expect(calendars).toEqual([
    {
      id: expect.any(String),
      label: "work",
      isOn: true,
      connection: { status: "ok", lastSyncAt: NOW },
      areNamesAllowed: null,
    },
  ]);
  expect(busyTimes).toEqual([{ sourceId: calendars[0].id, ...stretch(MEETING), title: null }]);
  const stored = JSON.stringify(sqlite.prepare("SELECT * FROM calendars").all());
  for (const place of [text, stored]) expect(place).not.toContain("Secret plan");
  expect(text).not.toContain(ANNA);
});

const errored = { calendars: { primary: { errors: [{ reason: "notFound" }], busy: [] } } };

test.each([
  ["Google is down", () => Response.json({}, { status: 503 }), "failing"],
  ["the calendar has an error", () => errored, "failing"],
  ["the answer has no calendar", () => ({ calendars: {} }), "failing"],
  ["the answer has no busy list", () => ({ calendars: { primary: {} } }), "failing"],
  ["a time is unreadable", () => answer({ ...MEETING, end: "soon" }), "failing"],
])("keeps the last known times when %s", async (_, reply, status) => {
  const { config } = createApp();
  const { personal, work } = await connectBoth(config);
  stubGoogle({ "token-personal": () => answer(DENTIST), "token-work": reply });
  vi.setSystemTime(NOW + 60_000);
  expect(await calendarPart(config)).toEqual({
    calendars: [
      { ...personal, connection: { status: "ok", lastSyncAt: NOW + 60_000 } },
      { ...work, connection: { status, lastSyncAt: NOW } },
    ],
    busyTimes: [
      { sourceId: personal.id, ...stretch(DENTIST), title: null },
      { sourceId: work.id, ...stretch(MEETING), title: null },
    ],
  });
});

test("a calendar that does not answer is given up after four seconds", async () => {
  const { config } = createApp();
  const { work } = await connectBoth(config);
  const askedPersonal = Promise.withResolvers<void>();
  const askedWork = Promise.withResolvers<void>();
  stubGoogle({
    "token-personal": () => {
      askedPersonal.resolve();
      return answer(DENTIST);
    },
    "token-work": () => {
      askedWork.resolve();
      return new Promise<never>(() => {});
    },
  });
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout", "clearTimeout"] });
  const reading = calendarPart(config);
  await Promise.all([askedPersonal.promise, askedWork.promise]);
  // Lets the answer that did come be read before the clock moves on.
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
  await vi.advanceTimersByTimeAsync(4100);
  const { calendars, busyTimes } = await reading;
  expect(calendars.map(({ connection }) => connection.status)).toEqual(["ok", "failing"]);
  expect(busyTimes.some(({ sourceId }) => sourceId === work.id)).toBe(true);
  expect(logs).toEqual(["calendar-read-failed CalendarError timeout"]);
});

test("tells an ended sign-in from a company that blocks the app", async () => {
  const { config } = createApp();
  const { work } = await connectBoth(config);
  stubGoogle(
    {},
    {
      "token-personal": () => refused("invalid_grant"),
      "token-work": () => refused("admin_policy_enforced"),
    },
  );
  const { calendars, busyTimes } = await calendarPart(config);
  expect(calendars.map(({ connection }) => connection)).toEqual([
    { status: "sign-in-expired", lastSyncAt: NOW },
    { status: "blocked" },
  ]);
  expect(busyTimes.map(({ sourceId }) => sourceId)).toContain(work.id);

  const calls = stubGoogle({});
  await calendarPart(config);
  const tried = calls.filter(({ url }) => url.href === GOOGLE_TOKEN).map(formOf);
  expect(tried.map((form) => form.get("refresh_token"))).toEqual(["token-work"]);
});

test("switching a calendar off deletes its times and stops reading it", async () => {
  const { config, sqlite } = createApp();
  const { personal, work } = await connectBoth(config);
  const put = (isOn: unknown) =>
    callAs(ANNA, config, `PUT /api/calendars/${work.id}`, { body: { isOn } });
  expect((await put(false)).status).toBe(204);
  const storedTimes = () =>
    sqlite.prepare("SELECT busy_times FROM calendars WHERE id = ?").get(work.id)?.["busy_times"];
  expect(storedTimes()).toBe("[]");

  const calls = stubGoogle({ "token-work": () => answer(MEETING) });
  const { calendars, busyTimes } = await calendarPart(config);
  expect(calendars.map(({ isOn }) => isOn)).toEqual([true, false]);
  expect(busyTimes.filter(({ sourceId }) => sourceId !== personal.id)).toEqual([]);
  expect(calls.filter(({ url }) => url.href === GOOGLE_TOKEN)).toHaveLength(1);

  expect((await put(true)).status).toBe(204);
  expect((await calendarPart(config)).busyTimes).toEqual([
    { sourceId: work.id, ...stretch(MEETING), title: null },
  ]);
  expect((await put("no")).status).toBe(400);
});

test("a calendar switched on again is unread until Google answers, not free", async () => {
  const { config } = createApp();
  const { work } = await connectBoth(config);
  for (const isOn of [false, true]) {
    // oxlint-disable-next-line no-await-in-loop -- off comes before on
    await callAs(ANNA, config, `PUT /api/calendars/${work.id}`, { body: { isOn } });
  }
  stubGoogle({ "token-work": () => Response.json({}, { status: 503 }) });
  const { calendars } = await calendarPart(config);
  expect(calendars).toContainEqual({
    ...work,
    connection: { status: "failing", lastSyncAt: null },
  });
});

test("times that arrive after a calendar is switched off are thrown away", async () => {
  const { config, sqlite } = createApp();
  const { work } = await connectBoth(config);
  stubGoogle({
    "token-work": async () => {
      await callAs(ANNA, config, `PUT /api/calendars/${work.id}`, { body: { isOn: false } });
      return answer(MEETING);
    },
  });
  expect((await calendarPart(config)).busyTimes).toEqual([]);
  const row = sqlite.prepare("SELECT busy_times FROM calendars WHERE id = ?").get(work.id);
  expect(row?.["busy_times"]).toBe("[]");
});

const LATER = { start: "2026-12-29T02:00:00Z", end: "2026-12-29T03:00:00Z" };
const unavailable = () => Response.json({}, { status: 503 });

/** Starts a slow read of the work calendar, runs `during` before it answers, then ends it. */
async function readSlowly(config: Config, late: () => unknown, during: () => Promise<void>) {
  let isFirst = true;
  stubGoogle({
    "token-work": async () => {
      if (!isFirst) return answer(LATER);
      isFirst = false;
      vi.setSystemTime(NOW + 120_000);
      await during();
      return late();
    },
  });
  vi.setSystemTime(NOW + 60_000);
  return calendarPart(config);
}

test.each([
  ["fails", unavailable],
  ["succeeds", () => answer(MEETING)],
])("an older read that %s late does not replace a newer one", async (_, late) => {
  const { config, sqlite } = createApp();
  const { work } = await connectBoth(config);
  const { calendars, busyTimes } = await readSlowly(config, late, async () => {
    await calendarPart(config);
  });
  const row = sqlite.prepare("SELECT * FROM calendars WHERE id = ?").get(work.id);
  expect(row).toMatchObject({
    status: "ok",
    last_sync_at: NOW + 120_000,
    busy_times: JSON.stringify([[Date.parse(LATER.start), Date.parse(LATER.end)]]),
  });
  expect(calendars).toContainEqual({
    ...work,
    connection: { status: "ok", lastSyncAt: NOW + 120_000 },
  });
  expect(busyTimes).toEqual([{ sourceId: work.id, ...stretch(LATER), title: null }]);
});

test.each([
  ["fails", unavailable],
  ["succeeds", () => answer(MEETING)],
])("a read that %s late does not undo a switch-off", async (_, late) => {
  const { config, sqlite } = createApp();
  const { work } = await connectBoth(config);
  const { busyTimes } = await readSlowly(config, late, async () => {
    for (const isOn of [false, true]) {
      // oxlint-disable-next-line no-await-in-loop -- off comes before on
      await callAs(ANNA, config, `PUT /api/calendars/${work.id}`, { body: { isOn } });
    }
  });
  expect(busyTimes).toEqual([]);
  const row = sqlite.prepare("SELECT * FROM calendars WHERE id = ?").get(work.id);
  expect(row).toMatchObject({ last_sync_at: null, busy_times: "[]" });
});

test("a calendar disconnected during a read is not listed", async () => {
  const { config } = createApp();
  const { personal, work } = await connectBoth(config);
  const { calendars, busyTimes } = await readSlowly(config, unavailable, async () => {
    await callAs(ANNA, config, `DELETE /api/calendars/${work.id}`);
  });
  expect(calendars.map(({ id }) => id)).toEqual([personal.id]);
  expect(busyTimes).toEqual([]);
});

test("disconnecting deletes the token and the times", async () => {
  const { config, sqlite } = createApp();
  const { personal, work } = await connectBoth(config);
  expect((await callAs(ANNA, config, `DELETE /api/calendars/${work.id}`)).status).toBe(204);
  expect(sqlite.prepare("SELECT id FROM calendars").all()).toEqual([{ id: personal.id }]);
});

test("one person cannot see, switch or disconnect another's calendar", async () => {
  const { config } = createApp();
  const { work } = await connectBoth(config);
  const before = await calendarPart(config);
  expect(await calendarPart(config, BINH)).toEqual({ calendars: [], busyTimes: [] });
  const target = `/api/calendars/${work.id}` as const;
  const put = await callAs(BINH, config, `PUT ${target}`, { body: { isOn: false } });
  expect(put.status).toBe(404);
  await callAs(BINH, config, `DELETE ${target}`);
  expect(await calendarPart(config)).toEqual(before);
});

test("no log line holds an address, token or time", async () => {
  const { config } = createApp();
  await connectBoth(config);
  const refusal = { error: "server_error", error_description: `${ANNA} at ${MEETING.start}` };
  stubGoogle(
    { "token-personal": () => answer({ ...DENTIST, end: ANNA }) },
    { "token-work": () => Response.json(refusal, { status: 500 }) },
  );
  await calendarPart(config);
  expect(logs.toSorted()).toEqual([
    "calendar-read-failed CalendarError invalid-time",
    "calendar-read-failed server_error",
  ]);
});
