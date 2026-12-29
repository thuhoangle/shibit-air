import Anthropic, { APIError, AuthenticationError, RateLimitError } from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { localDate } from "tinh-toan";
import { createZone } from "tinh-toan/zone.ts";
import type { ChatEvent, ChatFailure, ChatQuestion } from "#shared/chat.ts";
import { CHAT_DAYS, type HealthQuery, readChatHealth } from "#worker/chat-health.ts";
import type { Config } from "#worker/config.ts";
import { HttpError } from "#worker/http.ts";

const MODEL = "claude-opus-5-6";
const MAX_TOKENS = 16_000;
/** Requests to Claude for one question: each reading of the numbers takes one more. */
const MAX_TURNS = 5;

const INSTRUCTIONS = `You are the chat assistant inside Shibit Air, a personal health app on the user's phone. Talk about anything they bring up, not only health.

Answer in the language the user writes in, usually Vietnamese, in a warm and casual tone that matches theirs. Keep answers short enough to read on a phone, and go longer only when the question needs it. The app shows plain text, so write no Markdown: no asterisks, headings, tables or code fences.

read_health gives the numbers from the user's own band. Use it when an answer depends on their sleep, heart, breathing, temperature or steps, and leave it alone otherwise. Ask for no more days than the question needs. Give only numbers it returned. A missing date means nothing was recorded, not zero. A usual range is the person's own, from the 30 days before today. When isMadeUpSample is true, say that the numbers are sample data.

You cannot see their calendar, menstrual cycle, logged feelings or app settings, change anything in the app, or search the web. Say so when it matters. You are not a doctor: explain what the numbers can and cannot show, do not diagnose, and suggest seeing a doctor when something sounds worrying.`;

const readHealthTool = (config: Config, query: HealthQuery) =>
  betaTool({
    name: "read_health",
    description:
      "Reads the user's nights (times, minutes asleep, stages), naps, resting heart rate (bpm), HRV (ms), breathing rate (per minute), skin temperature during sleep (°C), blood oxygen (%) and steps for the most recent days, today included, with their usual ranges.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: `How many days to read, from ${CHAT_DAYS.min} to ${CHAT_DAYS.max}. Last night is 1.`,
        },
      },
      required: ["days"],
      additionalProperties: false,
    },
    run: async (input) => {
      const asked = Math.round(Number(input.days)) || CHAT_DAYS.usual;
      const days = Math.min(CHAT_DAYS.max, Math.max(CHAT_DAYS.min, asked));
      try {
        return JSON.stringify(await readChatHealth(config, query, days));
      } catch (error) {
        // What a tool throws is sent to Claude, and this message could quote stored data.
        console.error("chat-health-failed", error instanceof Error ? error.name : "unknown");
        throw new Error("The numbers could not be read right now.", { cause: error });
      }
    },
  });

function failureOf(error: unknown): ChatFailure {
  if (!(error instanceof APIError)) return "failed";
  if (error instanceof AuthenticationError) return "not-ready";
  if (error instanceof RateLimitError || error.type === "overloaded_error") return "busy";
  const status = error.status ?? 500;
  if (status >= 500) return "busy";
  return status >= 400 ? "rejected" : "failed";
}

function endOf(stopReason: string | null): ChatEvent {
  if (stopReason === "refusal") return { type: "failed", reason: "refused" };
  if (stopReason === "end_turn") return { type: "done", isCut: false };
  if (stopReason === "max_tokens") return { type: "done", isCut: true };
  return { type: "failed", reason: "failed" };
}

type Asking = {
  readonly config: Config;
  readonly query: HealthQuery;
  readonly question: ChatQuestion;
  readonly signal: AbortSignal;
};

async function* answer({ config, query, question, signal }: Asking): AsyncGenerator<ChatEvent> {
  const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });
  const today = localDate(createZone(query.timeZone).stampAt(query.now));
  const runner = client.beta.messages.toolRunner(
    {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      max_iterations: MAX_TURNS,
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
      // Runs a wrongly declined question again on another model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // A thread would keep the conversation at Anthropic between requests.
      thread: false,
      system: `${INSTRUCTIONS}\n\nToday is ${today} where the user is.`,
      tools: [readHealthTool(config, query)],
      messages: question.messages.map(({ role, text }) => ({ role, content: text })),
      stream: true,
    },
    { signal },
  );
  let stopReason: string | null = null;
  let hasText = false;
  for await (const turn of runner) {
    let isNewTurn = hasText;
    for await (const event of turn) {
      if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
        yield { type: "reading-health" };
      }
      if (event.type !== "content_block_delta" || event.delta.type !== "text_delta") continue;
      yield { type: "text", text: isNewTurn ? `\n\n${event.delta.text}` : event.delta.text };
      isNewTurn = false;
      hasText = true;
    }
    stopReason = (await turn.finalMessage()).stop_reason;
  }
  yield endOf(stopReason);
}

/** The status is sent before Claude answers, so what goes wrong later is told in the last line. */
export function streamAnswer(config: Config, query: HealthQuery, question: ChatQuestion): Response {
  if (!config.ANTHROPIC_API_KEY) throw new HttpError(503, "chat-not-ready");
  const encoder = new TextEncoder();
  const stopping = new AbortController();
  const { signal } = stopping;
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        for await (const event of answer({ config, query, question, signal })) send(event);
      } catch (error) {
        if (signal.aborted) return;
        // The message could quote the conversation, so only the kind of error is logged.
        const status = error instanceof APIError ? (error.status ?? "") : "";
        console.error("chat-failed", error instanceof Error ? error.name : "unknown", status);
        send({ type: "failed", reason: failureOf(error) });
      }
      if (!signal.aborted) controller.close();
    },
    // Leaving or pressing stop ends the request to Claude too, which stops its cost.
    cancel: () => stopping.abort(),
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson" } });
}
