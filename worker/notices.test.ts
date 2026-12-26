// @vitest-environment node
import { base64url, exportJWK, generateKeyPair, importJWK, jwtVerify } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { unstable_readConfig } from "wrangler";
import { createSample } from "#shared/sample.ts";
import type { PushDevice, PushState } from "#shared/push.ts";
import { DEFAULT_SETTINGS } from "#shared/settings.ts";
import { addCalendar } from "#worker/calendar-store.ts";
import { readCalendars } from "#worker/calendars.ts";
import type { Config } from "#worker/config.ts";
import { NOTICES_CRON } from "#worker/notices.ts";
import {
  ANNA,
  BINH,
  GOOGLE_FREE_BUSY,
  GOOGLE_TOKEN,
  ORIGIN,
  type Outgoing,
  callAs,
  captureLogs,
  createApp,
  runCron,
  stubNetwork,
} from "#worker/test-helpers.ts";

vi.mock("#worker/calendars.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("#worker/calendars.ts")>();
  return { ...real, readCalendars: vi.fn(real.readCalendars) };
});

const APPLE = "https://web.push.apple.com";
const at = (time: string) => Date.parse(`2026-12-${time}:00+07:00`);
const pair = await generateKeyPair("ES256", { extractable: true });
const PUSH_KEY = JSON.stringify(await exportJWK(pair.privateKey));
const phone = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
  "deriveBits",
])) as CryptoKeyPair;
const phoneKey = new Uint8Array(await crypto.subtle.exportKey("raw", phone.publicKey));

const device = (change: Partial<PushDevice> = {}): PushDevice => ({
  endpoint: `${APPLE}/phone-1`,
  p256dh: base64url.encode(phoneKey),
  auth: base64url.encode(new Uint8Array(16).fill(5)),
  timeZone: "Asia/Ho_Chi_Minh",
  switches: { bedtime: true, body: true },
  ...change,
});

const phoneOf = (number: number) => device({ endpoint: `${APPLE}/phone-${number}` });

let logs: string[] = [];
beforeEach(() => {
  logs = captureLogs();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const accepts = { [APPLE]: () => new Response(null, { status: 201 }) };
const put = (config: Config, body: unknown, email = ANNA) =>
  callAs(email, config, "PUT /api/push", { body });
/** Runs the notification cron at each of these times, one after the other. */
async function run(config: Config, ...times: string[]): Promise<void> {
  const [time, ...later] = times;
  if (time === undefined) return;
  vi.setSystemTime(at(time));
  await runCron(config, at(time), NOTICES_CRON);
  await run(config, ...later);
}
const pushState = async (config: Config, email = ANNA) =>
  (await (await callAs(email, config, "GET /api/push")).json()) as PushState;

const derive = async (
  secret: BufferSource,
  from: Uint8Array<ArrayBuffer>,
  info: Buffer,
  size: number,
) => {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const how = { name: "HKDF", hash: "SHA-256", salt: from, info: new Uint8Array(info) };
  return crypto.subtle.deriveBits(how, key, size * 8);
};

async function readMessage({ init }: Outgoing) {
  const sealed = new Uint8Array(init?.body as ArrayBuffer);
  const [salt, senderKey, text] = [
    sealed.slice(0, 16),
    sealed.slice(21, 86),
    sealed.slice(86),
  ] as const;
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const sender = await crypto.subtle.importKey("raw", senderKey, curve, false, []);
  const shared = await crypto.subtle.deriveBits(
    { name: "ECDH", public: sender },
    phone.privateKey,
    256,
  );
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), phoneKey, senderKey]);
  const secret = await derive(shared, new Uint8Array(16).fill(5), info, 32);
  const contentKey = await derive(secret, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const iv = await derive(secret, salt, Buffer.from("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, text);
  return JSON.parse(Buffer.from(plain).subarray(0, -1).toString()) as {
    readonly web_push: number;
    readonly notification: Readonly<Record<"title" | "body" | "navigate", string>>;
  };
}

type App = ReturnType<typeof createApp>;

/** Thirty steady days, then a last one with a high resting heart rate and a low HRV. */
function addDays({ sqlite }: App, userId: string, last = { restingHeartRate: 66, hrvMs: 30 }) {
  const insert = sqlite.prepare(
    "INSERT INTO days (user_id, date, data, updated_at) VALUES (?, ?, ?, 0)",
  );
  for (let back = 30; back >= 0; back -= 1) {
    const date = new Date(Date.UTC(2026, 11, 26 - back)).toISOString().slice(0, 10);
    const usual = { restingHeartRate: 57 + (back % 3), hrvMs: 46 + (back % 3) };
    insert.run(userId, date, JSON.stringify({ summary: back === 0 ? last : usual }));
  }
}

test("tells the bedtime once, about an hour before it, signed and readable only by the phone", async () => {
  const { config } = createApp({ PUSH_KEY });
  const calls = stubNetwork(accepts);
  expect((await put(config, device())).status).toBe(204);
  await run(config, "26T20:02", "26T22:32");
  expect(calls).toHaveLength(0);
  await run(config, "26T22:47", "26T23:02", "26T23:47", "27T00:02");
  expect(calls).toHaveLength(1);
  const [call] = calls;
  if (!call) throw new Error("nothing was sent");
  expect(await readMessage(call)).toEqual({
    web_push: 8030,
    notification: {
      title: "Tối nay ngủ trước 23:45",
      body: "Để dậy 7:00.",
      navigate: `${ORIGIN}/`,
    },
  });
  const headers = new Headers(call.init?.headers);
  expect(headers.get("TTL")).toBe(String(58 * 60));
  const [, token = "", key] =
    /^vapid t=(.+), k=(.+)$/.exec(headers.get("Authorization") ?? "") ?? [];
  expect(key).toBe((await pushState(config)).publicKey);
  const verified = await jwtVerify(
    token,
    await importJWK(await exportJWK(pair.publicKey), "ES256"),
    { audience: APPLE, subject: ORIGIN },
  );
  const { exp = 0 } = verified.payload;
  expect(exp - Date.now() / 1000).toBeLessThan(24 * 3600);
  await run(config, "27T22:47");
  expect(calls).toHaveLength(2);
});

test("tells about an unusual body once by day, without a measure or a value", async () => {
  const app = createApp({ PUSH_KEY });
  addDays(app, ANNA);
  const calls = stubNetwork(accepts);
  await put(app.config, device({ switches: { bedtime: false, body: true } }));
  await run(app.config, "26T06:17", "26T07:17");
  expect(calls).toHaveLength(0);
  await run(app.config, "26T08:02", "26T08:17", "26T20:02", "27T02:02");
  expect(calls).toHaveLength(1);
  const [call] = calls;
  if (!call) throw new Error("nothing was sent");
  const { notification } = await readMessage(call);
  expect(notification).toEqual({
    title: "Hôm nay cơ thể hơi khác mọi ngày",
    body: "Mở app để xem khác ở đâu.",
    navigate: `${ORIGIN}/canh-bao`,
  });
});

test("waits for the usual wake time of someone who sleeps late", async () => {
  const app = createApp({ PUSH_KEY });
  addDays(app, ANNA);
  const calls = stubNetwork(accepts);
  await callAs(ANNA, app.config, "PUT /api/settings", {
    body: { ...DEFAULT_SETTINGS, normalWakeMinute: 600 },
  });
  await put(app.config, device());
  await run(app.config, "26T09:17");
  expect(calls).toHaveLength(0);
  await run(app.config, "26T10:17");
  expect(calls).toHaveLength(1);
});

test("stays quiet on a usual day and never uses someone else's days", async () => {
  const app = createApp({ PUSH_KEY });
  addDays(app, ANNA, { restingHeartRate: 58, hrvMs: 47 });
  addDays(app, BINH);
  const calls = stubNetwork(accepts);
  await put(app.config, device());
  await run(app.config, "26T09:17");
  expect(calls).toHaveLength(0);
});

test("a refused message is tried again, a phone that is gone is forgotten", async () => {
  const { config } = createApp({ PUSH_KEY });
  let status = 503;
  const calls = stubNetwork({ [APPLE]: () => new Response(null, { status }) });
  await put(config, device());
  await run(config, "26T22:47");
  status = 410;
  await run(config, "26T23:02");
  expect(calls).toHaveLength(2);
  expect((await pushState(config)).devices).toEqual([]);
  expect(logs.join(" ")).not.toContain("phone-1");
});

test("a lost answer does not lead to a second message", async () => {
  const { config } = createApp({ PUSH_KEY });
  const calls = stubNetwork({
    [APPLE]: () => {
      throw new TypeError("connection lost");
    },
  });
  await put(config, device());
  await expect(run(config, "26T22:47")).rejects.toThrow("1 notifications");
  await run(config, "26T23:02");
  expect(calls).toHaveLength(1);
});

test("someone no longer invited gets nothing", async () => {
  const { config } = createApp({ PUSH_KEY });
  const calls = stubNetwork(accepts);
  await put(config, device());
  await run({ ...config, ALLOWED_EMAILS: BINH }, "26T22:47");
  expect(calls).toHaveLength(0);
});

test("follows a phone to another time zone, whatever other devices do", async () => {
  const { config } = createApp({ PUSH_KEY });
  const calls = stubNetwork(accepts);
  await put(config, device());
  await callAs(ANNA, config, "GET /api/snapshot?timeZone=UTC");
  const place = { endpoint: device().endpoint, timeZone: "Europe/Paris" };
  const move = (email: string, body: unknown) =>
    callAs(email, config, "PUT /api/push/time-zone", { body });
  expect((await move(ANNA, { ...place, timeZone: "Moon/Base" })).status).toBe(400);
  await move(BINH, { ...place, timeZone: "UTC" });
  expect((await move(ANNA, place)).status).toBe(204);
  await run(config, "26T22:47");
  expect(calls).toHaveLength(0);
  await run(config, "27T04:47");
  expect(calls).toHaveLength(1);
});

test("switching off and on again sends nothing twice, and a silent phone is forgotten", async () => {
  const app = createApp({ PUSH_KEY });
  const calls = stubNetwork(accepts);
  const off = device({ switches: { bedtime: false, body: false } });
  await put(app.config, device());
  await run(app.config, "26T22:47");
  await put(app.config, off);
  await put(app.config, device());
  await run(app.config, "26T23:02");
  expect(calls).toHaveLength(1);
  await put(app.config, off);
  await run(app.config, "29T20:02");
  expect(calls).toHaveLength(1);
  expect((await pushState(app.config)).devices).toEqual([]);
});

test("a dismissed alert is not sent, and is once it is brought back", async () => {
  const app = createApp({ PUSH_KEY });
  addDays(app, ANNA);
  const calls = stubNetwork(accepts);
  await put(app.config, device());
  await callAs(ANNA, app.config, "PUT /api/alerts/2026-12-26/several-measures");
  await run(app.config, "26T09:17");
  expect(calls).toHaveLength(0);
  await callAs(ANNA, app.config, "DELETE /api/alerts/2026-12-26");
  await run(app.config, "26T10:17");
  expect(calls).toHaveLength(1);
});

test("one measure alone is not sent, even three days in a row", async () => {
  const app = createApp({ PUSH_KEY });
  addDays(app, ANNA, { restingHeartRate: 66, hrvMs: 47 });
  app.sqlite
    .prepare("UPDATE days SET data = ? WHERE date IN ('2026-12-24', '2026-12-25')")
    .run(JSON.stringify({ summary: { restingHeartRate: 66, hrvMs: 47 } }));
  const calls = stubNetwork(accepts);
  await put(app.config, device());
  await run(app.config, "26T09:17");
  expect(calls).toHaveLength(0);
});

test("a message does not outlive the bedtime it names", async () => {
  const { config } = createApp({ PUSH_KEY });
  const calls = stubNetwork(accepts);
  const body = { ...DEFAULT_SETTINGS, targetMinutes: 600, preparationMinutes: 0 };
  expect((await callAs(ANNA, config, "PUT /api/settings", { body })).status).toBe(204);
  await put(config, device());
  await run(config, "26T20:17");
  const [call] = calls;
  if (!call) throw new Error("nothing was sent");
  const { title } = (await readMessage(call)).notification;
  expect(title).toBe("Tối nay ngủ trước 21:00");
  expect(new Headers(call.init?.headers).get("TTL")).toBe(String(43 * 60));
});

test.each([
  ["an early event, without its time", "ok", "Vì mai có lịch sớm."],
  ["an ended sign-in instead of old events", "sign-in-expired", "App chưa đọc được lịch mới nhất."],
] as const)("explains the bedtime with %s", async (_, status, reason) => {
  const app = createApp({ PUSH_KEY });
  await addCalendar(app.config, ANNA, "work", "token-work");
  const early = { start: at("27T06:00"), end: at("27T07:00") };
  const calls = stubNetwork({
    ...accepts,
    [GOOGLE_TOKEN]: () => ({ access_token: "access" }),
    [GOOGLE_FREE_BUSY]: () => ({
      calendars: {
        "anna@example.test": {
          busy: [
            {
              start: new Date(early.start).toISOString(),
              end: new Date(early.end).toISOString(),
            },
          ],
        },
      },
    }),
  });
  app.sqlite
    .prepare("UPDATE calendars SET status = ?, last_sync_at = ?, busy_times = ?")
    .run(status, at("21T08:00"), JSON.stringify([[early.start, early.end]]));
  await put(app.config, device());
  await run(app.config, "26T21:17");
  const call = calls.find(({ url }) => url.origin === APPLE);
  if (!call) throw new Error("nothing was sent");
  expect((await readMessage(call)).notification.body).toBe(reason);
});

type Busy = readonly (readonly [start: string, end: string])[];

/** A phone and one work calendar for each entry; `busy` is what Google answers from now on. */
async function appWithCalendars(...calendars: { busy: Busy }[]) {
  const app = createApp({ PUSH_KEY });
  const tokens = calendars.map((_, index) => `token-${index}`);
  await Promise.all(tokens.map((token) => addCalendar(app.config, ANNA, "work", token)));
  const calls = stubNetwork({
    ...accepts,
    [GOOGLE_TOKEN]: ({ init }: Outgoing) => ({
      access_token: new URLSearchParams(String(init?.body)).get("refresh_token"),
    }),
    [GOOGLE_FREE_BUSY]: ({ init }: Outgoing) => {
      const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      const busy = calendars[tokens.indexOf(token)]?.busy.map(([start, end]) => ({
        start: `2026-12-${start}:00+07:00`,
        end: `2026-12-${end}:00+07:00`,
      }));
      return { calendars: { "anna@example.test": { busy } } };
    },
  });
  await put(app.config, device({ switches: { bedtime: true, body: false } }));
  const sent = () => calls.filter(({ url }) => url.origin === APPLE);
  const reads = () => calls.filter(({ url }) => url.href.startsWith(GOOGLE_FREE_BUSY));
  const titles = async () =>
    (await Promise.all(sent().map(readMessage))).map(({ notification }) => notification.title);
  return { ...app, sent, reads, titles };
}

test("follows a bedtime across midnight and sends it once", async () => {
  const { config } = createApp({ PUSH_KEY });
  const calls = stubNetwork(accepts);
  const change = (normalWakeMinute: number) =>
    callAs(ANNA, config, "PUT /api/settings", { body: { ...DEFAULT_SETTINGS, normalWakeMinute } });
  await put(config, device());
  await change(7 * 60 + 45);
  await run(config, "26T23:17");
  expect(calls).toHaveLength(0);
  await run(config, "26T23:32", "26T23:47", "27T00:02", "27T00:17", "27T00:32");
  expect(calls).toHaveLength(1);
  await change(9 * 60);
  await run(config, "28T00:32");
  expect(calls).toHaveLength(1);
  await run(config, "28T00:47", "28T01:02", "28T01:47");
  expect(calls).toHaveLength(2);
});

test("an early event added in the evening moves the message forward", async () => {
  const calendar: { busy: Busy } = { busy: [] };
  const { config, sent, titles } = await appWithCalendars(calendar);
  await run(config, "26T18:02", "26T19:02");
  calendar.busy = [["27T06:00", "27T07:00"]];
  await run(config, "26T20:02", "26T21:02");
  expect(sent()).toHaveLength(0);
  await run(config, "26T21:17", "26T21:32");
  expect(await titles()).toEqual(["Tối nay ngủ trước 22:15"]);
});

test("an event that is taken away just before sending moves the message back", async () => {
  const calendar: { busy: Busy } = { busy: [["27T06:00", "27T07:00"]] };
  const { config, sent, titles } = await appWithCalendars(calendar);
  await run(config, "26T21:02");
  calendar.busy = [];
  await run(config, "26T21:17", "26T22:32");
  expect(sent()).toHaveLength(0);
  await run(config, "26T22:47");
  expect(await titles()).toEqual(["Tối nay ngủ trước 23:45"]);
});

test("a longer sleep target sends at the next run while bedtime is still ahead", async () => {
  const { config, titles, sent } = await appWithCalendars();
  await run(config, "26T21:47");
  const body = { ...DEFAULT_SETTINGS, targetMinutes: 8 * 60 + 45 };
  await callAs(ANNA, config, "PUT /api/settings", { body });
  await run(config, "26T22:02");
  expect(await titles()).toEqual(["Tối nay ngủ trước 22:15"]);
  expect(new Headers(sent()[0]?.init?.headers).get("TTL")).toBe(String(13 * 60));
});

test("sends nothing once bedtime has passed", async () => {
  const { config, sent } = await appWithCalendars();
  await run(config, "26T23:47", "27T01:02", "27T06:47", "27T12:02");
  expect(sent()).toHaveLength(0);
});

test("a run that starts late goes by the real time", async () => {
  const { config, sent } = await appWithCalendars();
  vi.setSystemTime(at("26T23:52"));
  await runCron(config, at("26T23:32"), NOTICES_CRON);
  expect(sent()).toHaveLength(0);
});

test("tells an early bedtime in the late afternoon", async () => {
  const { config, titles } = await appWithCalendars({ busy: [["27T05:00", "27T06:00"]] });
  const body = { ...DEFAULT_SETTINGS, targetMinutes: 9 * 60, preparationMinutes: 2 * 60 };
  await callAs(ANNA, config, "PUT /api/settings", { body });
  await run(config, "26T17:02", "26T17:17");
  expect(await titles()).toEqual(["Tối nay ngủ trước 18:00"]);
});

test("an event just after midnight sends nothing in the afternoon", async () => {
  const { config, reads, sent } = await appWithCalendars({ busy: [["27T00:00", "27T01:00"]] });
  await readCalendars(config, ANNA, at("26T08:00"));
  const before = reads().length;
  await run(config, "26T09:02", "26T14:02", "26T15:17", "26T15:47");
  expect(sent()).toHaveLength(0);
  expect(reads()).toHaveLength(before);
});

test("asks Google once an hour in the evening and right before sending", async () => {
  const { config, reads, sent } = await appWithCalendars({ busy: [] });
  await run(config, "26T12:02", "26T16:02", "26T16:47");
  expect(reads()).toHaveLength(0);
  await run(config, "26T21:02", "26T21:17", "26T21:32", "26T21:47");
  expect(reads()).toHaveLength(1);
  await run(config, "26T22:02", "26T22:47");
  expect(reads()).toHaveLength(3);
  expect(sent()).toHaveLength(1);
  await run(config, "26T23:02", "27T00:02");
  expect(reads()).toHaveLength(3);
});

test("says that only some calendars could be read", async () => {
  const { config, sqlite, sent } = await appWithCalendars({ busy: [] }, { busy: [] });
  sqlite.exec(
    "UPDATE calendars SET status = 'sign-in-expired' WHERE id = (SELECT min(id) FROM calendars)",
  );
  await run(config, "26T22:47");
  const [call] = sent();
  if (!call) throw new Error("nothing was sent");
  expect((await readMessage(call)).notification.body).toBe("App chưa đọc được hết lịch.");
});

test("the schedule in wrangler.jsonc starts the notifications", () => {
  const { triggers } = unstable_readConfig({ config: "wrangler.jsonc" });
  expect(triggers.crons).toContain(NOTICES_CRON);
});

test("keeps five phones for each person, and lets those five change", async () => {
  const { config } = createApp({ PUSH_KEY });
  stubNetwork();
  const saved = await Promise.all([1, 2, 3, 4, 5, 6].map((number) => put(config, phoneOf(number))));
  const statuses = saved.map(({ status }) => status);
  expect(statuses.toSorted()).toEqual([204, 204, 204, 204, 204, 409]);
  const accepted = statuses.indexOf(204) + 1;
  expect((await put(config, phoneOf(accepted))).status).toBe(204);
  expect((await put(config, phoneOf(7), BINH)).status).toBe(204);
});

test("people see and change only their own phones", async () => {
  const { config } = createApp({ PUSH_KEY });
  stubNetwork();
  await put(config, device());
  const off = device({ switches: { bedtime: false, body: false } });
  expect((await pushState(config, BINH)).devices).toEqual([]);
  await put(config, off, BINH);
  expect((await pushState(config)).devices).toEqual([
    { endpoint: device().endpoint, switches: { bedtime: true, body: true } },
  ]);
  await put(config, off);
  expect((await pushState(config)).devices).toEqual([
    { endpoint: off.endpoint, switches: off.switches },
  ]);
});

test.each([
  ["another host", { endpoint: "https://evil.example.test/x" }],
  ["a look-alike host", { endpoint: "https://web.push.apple.com.example.test/x" }],
  ["plain http", { endpoint: "http://web.push.apple.com/x" }],
  ["another port", { endpoint: "https://web.push.apple.com:8443/x" }],
  ["a short key", { p256dh: "abc" }],
  ["a key that is not on the curve", { p256dh: "A".repeat(87) }],
  ["an unknown time zone", { timeZone: "Moon/Base" }],
])("refuses %s", async (_, change) => {
  const { config } = createApp({ PUSH_KEY });
  stubNetwork();
  expect((await put(config, device(change))).status).toBe(400);
  expect((await pushState(config)).devices).toEqual([]);
});

test("offers no key when none is set or the app shows the sample", async () => {
  stubNetwork();
  expect((await pushState(createApp().config)).publicKey).toBeNull();
  const sample = createApp({ PUSH_KEY, DATA_SOURCE: "sample" });
  expect((await pushState(sample.config)).publicKey).toBeNull();
});

test("never names an event, even when the calendars give names", async () => {
  const { config } = createApp({ PUSH_KEY });
  const calls = stubNetwork(accepts);
  await put(config, device());
  const { calendars, busyTimes } = createSample();
  const early = { sourceId: "mau-ca-nhan", start: at("26T06:00"), end: at("26T07:00") };
  const named = [...busyTimes, { ...early, title: "Ra sân bay" }];
  vi.mocked(readCalendars).mockResolvedValueOnce({ calendars, busyTimes: named });
  await run(config, "25T22:02");
  const [call] = calls;
  if (!call) throw new Error("nothing was sent");
  const message = await readMessage(call);
  expect(message.notification.body).toBe("Vì mai có lịch sớm.");
  const text = JSON.stringify(message);
  const titles = named.flatMap(({ title }) => title ?? []);
  expect(titles.length).toBeGreaterThan(4);
  expect(titles.filter((title) => text.includes(title))).toEqual([]);
});
