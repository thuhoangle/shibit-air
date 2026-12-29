import type { LocalDate } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { CHAT_LIMITS, parseChatQuestion } from "#shared/chat.ts";
import { isLocalDate, parseFeelings } from "#shared/input.ts";
import { type PushState, parsePhonePlace, parsePushDevice } from "#shared/push.ts";
import { createSample } from "#shared/sample.ts";
import { ALERT_RULES, type AlertRule, parseSettings } from "#shared/settings.ts";
import { hasCalendar, removeCalendar, switchCalendar } from "#worker/calendar-store.ts";
import { streamAnswer } from "#worker/chat.ts";
import type { Config } from "#worker/config.ts";
import { forgetHealth } from "#worker/health-connection.ts";
import { HttpError, noContent } from "#worker/http.ts";
import { type SignInTarget, finishSignIn, startSignIn } from "#worker/oauth.ts";
import { listOwnDevices, movePhone, saveDevice, silencePhone } from "#worker/push-store.ts";
import {
  addPeriodStart,
  dismissAlert,
  recordOwner,
  removePeriodStart,
  restoreAlerts,
  saveFeelings,
  saveSettings,
} from "#worker/records.ts";
import { saveSampleSwitch } from "#worker/sample-calendars.ts";
import { closeSession } from "#worker/session.ts";
import { readSnapshot } from "#worker/snapshot.ts";
import { isReceiverKey, readPublicKey } from "#worker/web-push.ts";

export type Call = {
  readonly request: Request;
  readonly url: URL;
  readonly config: Config;
  readonly userId: string;
  readonly parameters: Readonly<Record<string, string>>;
};

export type Method = "GET" | "POST" | "PUT" | "DELETE";
type Handler = (call: Call) => Promise<Response>;
type Route = {
  readonly path: string;
  readonly methods: Readonly<Partial<Record<Method, Handler>>>;
};

const DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh";
const MAX_BODY_BYTES = 16 * 1024;

const badInput = () => new HttpError(400, "bad-input");
const notFound = () => new HttpError(404, "not-found");

/** Stops at the limit instead of trusting Content-Length, which a request may leave out. */
async function readText(request: Request, limit: number): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for await (const chunk of request.body ?? []) {
    bytes += chunk.byteLength;
    if (bytes > limit) throw new HttpError(413, "too-large");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

async function readJson(request: Request, limit = MAX_BODY_BYTES): Promise<unknown> {
  const text = await readText(request, limit);
  try {
    return JSON.parse(text);
  } catch {
    throw badInput();
  }
}

function dateOf({ parameters }: Call): LocalDate {
  const date = parameters["date"] ?? "";
  if (!isLocalDate(date)) throw badInput();
  return date;
}

/** Zones ahead of UTC may already be on the next date. */
function pastDateOf(call: Call): LocalDate {
  const date = dateOf(call);
  if (date > addDays(new Date().toISOString().slice(0, 10), 1)) throw badInput();
  return date;
}

function ruleOf({ parameters }: Call): AlertRule {
  const rule = ALERT_RULES.find((name) => name === parameters["rule"]);
  if (!rule) throw badInput();
  return rule;
}

function checkTimeZone(timeZone: string): string {
  // Intl also accepts plain offsets, which know nothing about daylight saving time.
  if (/^[+-]/.test(timeZone)) throw badInput();
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(0);
    return timeZone;
  } catch {
    throw badInput();
  }
}

const timeZoneOf = ({ url }: Call): string =>
  checkTimeZone(url.searchParams.get("timeZone") ?? DEFAULT_TIME_ZONE);

async function calendarTargetOf({ url, config, userId }: Call): Promise<SignInTarget> {
  const calendarId = url.searchParams.get("id");
  if (calendarId !== null) {
    if (!(await hasCalendar(config.DB, userId, calendarId))) throw notFound();
    return { provider: "calendar", calendarId };
  }
  const label = url.searchParams.get("label");
  if (label !== "personal" && label !== "work") throw badInput();
  return { provider: "calendar", label };
}

function isSwitch(input: unknown): input is { readonly isOn: boolean } {
  return (
    typeof input === "object" &&
    input !== null &&
    "isOn" in input &&
    typeof input.isOn === "boolean"
  );
}

const isSampleCalendar = (id: string): boolean =>
  createSample().calendars.some((calendar) => calendar.id === id);

async function changeCalendar({ request, config, userId, parameters }: Call): Promise<Response> {
  const input = await readJson(request);
  if (!isSwitch(input)) throw badInput();
  const id = parameters["id"] ?? "";
  if (config.DATA_SOURCE === "sample") {
    if (!isSampleCalendar(id)) throw notFound();
    await saveSampleSwitch(config.DB, userId, id, input.isOn ? "on" : "off");
  } else if (!(await switchCalendar(config.DB, userId, id, input.isOn))) {
    throw notFound();
  }
  return noContent();
}

async function deleteCalendar({ config, userId, parameters }: Call): Promise<Response> {
  const id = parameters["id"] ?? "";
  if (config.DATA_SOURCE !== "sample") await removeCalendar(config.DB, userId, id);
  else if (isSampleCalendar(id)) await saveSampleSwitch(config.DB, userId, id, "removed");
  return noContent();
}

async function readPush({ config, userId }: Call): Promise<Response> {
  const state: PushState = {
    publicKey: config.DATA_SOURCE === "real" ? readPublicKey(config) : null,
    devices: await listOwnDevices(config.DB, userId),
  };
  return Response.json(state);
}

async function changePush({ request, url, config, userId }: Call): Promise<Response> {
  const device = parsePushDevice(await readJson(request));
  if (!device || !(await isReceiverKey(device.p256dh))) throw badInput();
  checkTimeZone(device.timeZone);
  const { bedtime, body } = device.switches;
  if (!bedtime && !body) await silencePhone(config.DB, userId, device.endpoint);
  else if (!(await saveDevice(config.DB, userId, device, url.origin))) {
    throw new HttpError(409, "too-many-phones");
  }
  return noContent();
}

async function changePhoneZone({ request, config, userId }: Call): Promise<Response> {
  const place = parsePhonePlace(await readJson(request));
  if (!place) throw badInput();
  checkTimeZone(place.timeZone);
  await movePhone(config.DB, userId, place);
  return noContent();
}

async function askChat({ request, config, userId }: Call): Promise<Response> {
  const question = parseChatQuestion(await readJson(request, CHAT_LIMITS.bodyBytes));
  if (!question) throw badInput();
  const timeZone = checkTimeZone(question.timeZone);
  return streamAnswer(config, { userId, now: Date.now(), timeZone }, question);
}

/** Runs a change to the user's own entries, in the sample's or the real records. */
function change(write: (db: D1Database, owner: string, call: Call) => Promise<void>): Handler {
  return async (call) => {
    await write(call.config.DB, recordOwner(call.config, call.userId), call);
    return noContent();
  };
}

export const ROUTES: readonly Route[] = [
  {
    path: "snapshot",
    methods: {
      GET: async (call) => {
        const { config, userId } = call;
        const query = { userId, now: Date.now(), timeZone: timeZoneOf(call) };
        return Response.json(await readSnapshot(config, query));
      },
    },
  },
  {
    path: "settings",
    methods: {
      PUT: change(async (db, owner, { request }) => {
        const settings = parseSettings(await readJson(request));
        if (!settings) throw badInput();
        await saveSettings(db, owner, settings);
      }),
    },
  },
  {
    path: "cycle/periods/:date",
    methods: {
      PUT: change((db, owner, call) => addPeriodStart(db, owner, pastDateOf(call))),
      DELETE: change((db, owner, call) => removePeriodStart(db, owner, dateOf(call))),
    },
  },
  {
    path: "cycle/feelings/:date",
    methods: {
      PUT: change(async (db, owner, call) => {
        const date = pastDateOf(call);
        const names = parseFeelings(await readJson(call.request));
        if (!names) throw badInput();
        await saveFeelings(db, owner, { date, names });
      }),
    },
  },
  {
    path: "alerts/:date/:rule",
    methods: {
      PUT: change((db, owner, call) =>
        dismissAlert(db, owner, { date: dateOf(call), rule: ruleOf(call) }),
      ),
    },
  },
  {
    path: "alerts/:date",
    methods: { DELETE: change((db, owner, call) => restoreAlerts(db, owner, dateOf(call))) },
  },
  {
    path: "connect/callback",
    methods: { GET: ({ config, userId, url }) => finishSignIn(config, userId, url) },
  },
  {
    path: "connect/health",
    methods: {
      GET: ({ config, userId, url }) =>
        startSignIn(config, userId, { provider: "health" }, url.origin),
      DELETE: async ({ config, userId }) => {
        if (config.DATA_SOURCE !== "sample") await forgetHealth(config.DB, userId);
        return noContent();
      },
    },
  },
  {
    path: "connect/calendar",
    methods: {
      GET: async (call) =>
        startSignIn(call.config, call.userId, await calendarTargetOf(call), call.url.origin),
    },
  },
  {
    path: "session",
    methods: {
      DELETE: async ({ request, config }) => {
        const response = noContent();
        response.headers.append("Set-Cookie", await closeSession(config.DB, request));
        return response;
      },
    },
  },
  { path: "push", methods: { GET: readPush, PUT: changePush } },
  { path: "push/time-zone", methods: { PUT: changePhoneZone } },
  { path: "chat", methods: { POST: askChat } },
  { path: "calendars/:id", methods: { PUT: changeCalendar, DELETE: deleteCalendar } },
];

function match(pattern: string, path: string): Record<string, string> | null {
  const expected = pattern.split("/");
  const given = path.split("/");
  if (expected.length !== given.length) return null;
  const parameters: Record<string, string> = {};
  for (const [index, name] of expected.entries()) {
    const value = given[index] ?? "";
    if (name.startsWith(":")) parameters[name.slice(1)] = value;
    else if (name !== value) return null;
  }
  return parameters;
}

/** Other sites can make a signed-in browser send requests, but not with this site's Origin. */
function refuseOtherSites({ request, url }: Call): void {
  if (request.headers.get("Origin") !== url.origin) throw new HttpError(403, "wrong-origin");
}

export async function route(call: Omit<Call, "parameters">): Promise<Response> {
  const path = call.url.pathname.replace(/^\/api\//, "");
  for (const { path: pattern, methods } of ROUTES) {
    const parameters = match(pattern, path);
    if (!parameters) continue;
    const { method } = call.request;
    const handler = Object.hasOwn(methods, method) ? methods[method as Method] : undefined;
    if (!handler) throw new HttpError(405, "wrong-method");
    const matched = { ...call, parameters };
    if (method !== "GET") refuseOtherSites(matched);
    return handler(matched);
  }
  throw notFound();
}
