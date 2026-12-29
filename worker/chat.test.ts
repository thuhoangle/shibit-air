// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import type { ChatEvent, ChatMessage } from "#shared/chat.ts";
import {
  ANNA,
  type Outgoing,
  callAs,
  captureLogs,
  createApp,
  stubNetwork,
} from "#worker/test-helpers.ts";

const CLAUDE = "https://api.anthropic.com/v1/messages";
const KEY = "invented";
const HELLO: ChatMessage[] = [{ role: "user", text: "Chào" }];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Block = { readonly type: "text"; readonly text: string } | { readonly days: unknown };

/** What Claude sends for one turn, as server-sent events. */
function turn(block: Block, stopReason: string): Response {
  const isText = "text" in block;
  const events = [
    {
      type: "message_start",
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-6",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    {
      type: "content_block_start",
      index: 0,
      content_block: isText
        ? { type: "text", text: "" }
        : { type: "tool_use", id: "toolu_1", name: "read_health", input: {} },
    },
    {
      type: "content_block_delta",
      index: 0,
      delta: isText
        ? { type: "text_delta", text: block.text }
        : { type: "input_json_delta", partial_json: JSON.stringify(block) },
    },
    { type: "content_block_stop", index: 0 },
    {
      type: "message_delta",
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 5 },
    },
    { type: "message_stop" },
  ];
  const text = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  return new Response(text.join(""), { headers: { "Content-Type": "text/event-stream" } });
}

const say = (text: string, stopReason = "end_turn") => turn({ type: "text", text }, stopReason);

function claudeAnswers(...turns: readonly Response[]): Outgoing[] {
  const waiting = [...turns];
  return stubNetwork({ [CLAUDE]: () => waiting.shift() });
}

const sample = () => createApp({ DATA_SOURCE: "sample", ANTHROPIC_API_KEY: KEY }).config;

const ask = (config = sample(), messages: unknown = HELLO, timeZone = "Asia/Ho_Chi_Minh") =>
  callAs(ANNA, config, "POST /api/chat", { body: { messages, timeZone } });

async function eventsOf(response: Response): Promise<ChatEvent[]> {
  const lines = (await response.text()).trim().split("\n");
  return lines.map((line) => JSON.parse(line) as ChatEvent);
}

const sent = ({ init }: Outgoing) => JSON.parse(String(init?.body));

test("passes the conversation on and sends the answer back", async () => {
  const calls = claudeAnswers(say("Chào bạn"));
  const messages = [...HELLO, { role: "assistant", text: "Ơi" }, { role: "user", text: "Khỏe?" }];
  const response = await ask(sample(), messages);
  expect(await eventsOf(response)).toEqual([
    { type: "text", text: "Chào bạn" },
    { type: "done", isCut: false },
  ]);
  expect(calls).toHaveLength(1);
  expect(calls.map(sent)[0].messages.map(({ role }: { role: string }) => role)).toEqual([
    "user",
    "assistant",
    "user",
  ]);
  expect(new Headers(calls[0]?.init?.headers).get("Authorization")).toBe(`Bearer ${KEY}`);
});

test("gives Claude the band's numbers only when it asks, and nothing private besides", async () => {
  const calls = claudeAnswers(turn({ days: 2 }, "tool_use"), say("Bạn ngủ 6 giờ 15 phút"));
  expect(await eventsOf(await ask())).toEqual([
    { type: "reading-health" },
    { type: "text", text: "Bạn ngủ 6 giờ 15 phút" },
    { type: "done", isCut: false },
  ]);
  expect(JSON.stringify(sent(calls[0] as Outgoing))).not.toContain("minutesAsleep");
  expect(sent(calls[0] as Outgoing).system).toContain("Today is 2026-12-25");
  const second = JSON.stringify(sent(calls[1] as Outgoing));
  expect(second).not.toContain(ANNA);
  const [result] = sent(calls[1] as Outgoing).messages.at(-1).content;
  const health = JSON.parse(typeof result.content === "string" ? result.content : "null");
  expect(health).toMatchObject({ isMadeUpSample: true, today: "2026-12-25", from: "2026-12-24" });
  expect(health.nights.map(({ wakeDate }: { wakeDate: string }) => wakeDate)).toEqual([
    "2026-12-24",
    "2026-12-25",
  ]);
  expect(health.byDate.hrv).toEqual({ "2026-12-24": 45, "2026-12-25": 38 });
  expect(Object.keys(health).toSorted()).toEqual(
    ["byDate", "from", "isMadeUpSample", "naps", "nights", "today", "usualRanges"].toSorted(),
  );
});

test("a real account without numbers gives empty lists, not the sample", async () => {
  const calls = claudeAnswers(turn({ days: 500 }, "tool_use"), say("Chưa có số"));
  const { config } = createApp({ ANTHROPIC_API_KEY: KEY });
  await eventsOf(await ask(config));
  const [result] = sent(calls[1] as Outgoing).messages.at(-1).content;
  expect(JSON.parse(result.content)).toMatchObject({ isMadeUpSample: false, nights: [] });
});

test("tells when an answer was cut or declined", async () => {
  claudeAnswers(say("Dài", "max_tokens"));
  expect((await eventsOf(await ask())).at(-1)).toEqual({ type: "done", isCut: true });
  claudeAnswers(say("", "refusal"));
  expect((await eventsOf(await ask())).at(-1)).toEqual({ type: "failed", reason: "refused" });
});

test.each([
  [401, "authentication_error", "not-ready"],
  [400, "invalid_request_error", "rejected"],
])(
  "tells the reason for a %i from Claude without logging its words",
  async (status, type, reason) => {
    const logs = captureLogs();
    const error = { type: "error", error: { type, message: "secret words" } };
    stubNetwork({ [CLAUDE]: () => Response.json(error, { status }) });
    expect(await eventsOf(await ask())).toEqual([{ type: "failed", reason }]);
    expect(logs.join("\n")).toContain("chat-failed");
    expect(logs.join("\n")).not.toContain("secret words");
  },
);

test("stops asking Claude when the person leaves", async () => {
  let signal: AbortSignal | null | undefined;
  stubNetwork({
    [CLAUDE]: ({ init }) => {
      signal = init?.signal;
      return new Promise(() => {});
    },
  });
  const response = await ask();
  await vi.waitFor(() => expect(signal).toBeDefined());
  await response.body?.cancel();
  expect(signal?.aborted).toBe(true);
});

test("says the chat is not ready without a key", async () => {
  const { config } = createApp();
  expect((await ask(config)).status).toBe(503);
});

test.each([
  ["no messages", []],
  ["an answer last", [...HELLO, { role: "assistant", text: "Ơi" }]],
  ["two questions in a row", [...HELLO, ...HELLO]],
  ["an unknown role", [{ role: "system", text: "Chào" }]],
  ["an empty question", [{ role: "user", text: " " }]],
  ["a question that is too long", [{ role: "user", text: "a".repeat(4001) }]],
])("refuses %s", async (_, messages) => {
  const calls = stubNetwork();
  expect((await ask(sample(), messages)).status).toBe(400);
  expect(calls).toEqual([]);
});

test("refuses an unknown time zone, and questions from other sites", async () => {
  const calls = stubNetwork();
  expect((await ask(sample(), HELLO, "Mars/Base")).status).toBe(400);
  const body = { messages: HELLO, timeZone: "UTC" };
  const origin = "https://evil.example.test";
  const response = await callAs(ANNA, sample(), "POST /api/chat", { body, origin });
  expect(response.status).toBe(403);
  expect(calls).toEqual([]);
});
