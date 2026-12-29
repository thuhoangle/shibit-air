import { useSyncExternalStore } from "react";
import {
  deleteAllSavedChats,
  deleteSavedChats,
  readMessages,
  saveChat,
} from "#app/chat-history.ts";
import {
  CHAT_LIMITS,
  type ChatEvent,
  type ChatFailure,
  type ChatMessage,
  type ChatQuestion,
} from "#shared/chat.ts";

export type ChatProblem = ChatFailure | "too-long" | "offline" | "signed-out";

export type Chat = {
  /** Null until the first question. */
  readonly id: string | null;
  readonly messages: readonly ChatMessage[];
  readonly status: "idle" | "thinking" | "reading-health" | "writing";
  readonly problem: ChatProblem | null;
  /** The last answer reached the longest length allowed. */
  readonly isCut: boolean;
};

const EMPTY: Chat = { id: null, messages: [], status: "idle", problem: null, isCut: false };

/** Kept outside the screen, so an answer goes on while another tab is open. */
let chat = EMPTY;
let asking: AbortController | null = null;
const listeners = new Set<() => void>();

function show(change: Partial<Chat>): void {
  chat = { ...chat, ...change };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function save(): void {
  if (chat.id !== null && chat.messages.length > 0) saveChat(chat.id, chat.messages);
}

export const useChat = (): Chat => useSyncExternalStore(subscribe, () => chat);

export const isChatFull = ({ messages }: Chat): boolean =>
  messages.length >= CHAT_LIMITS.messages - 1;

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- each part arrives after the one before it
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) yield JSON.parse(line) as ChatEvent;
  }
}

function problemOf(status: number): ChatProblem {
  if (status === 401 || status === 403) return "signed-out";
  if (status === 413) return "too-long";
  return status === 503 ? "not-ready" : "failed";
}

function send(messages: readonly ChatMessage[], signal: AbortSignal): Promise<Response> {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const question: ChatQuestion = { messages, timeZone };
  return fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(question),
    signal,
  });
}

type Receiving = { readonly asked: readonly ChatMessage[]; readonly signal: AbortSignal };

/** Returns what went wrong, or null once the whole answer is shown. */
async function showAnswer(
  body: ReadableStream<Uint8Array>,
  { asked, signal }: Receiving,
): Promise<ChatProblem | null> {
  let text = "";
  for await (const event of readEvents(body)) {
    if (signal.aborted) return null;
    if (event.type === "failed") return event.reason;
    if (event.type === "done") {
      show({ isCut: event.isCut });
      return text === "" ? "failed" : null;
    }
    if (event.type === "text") {
      text += event.text;
      show({ messages: [...asked, { role: "assistant", text }], status: "writing" });
    } else show({ status: event.type });
  }
  return "failed";
}

async function receive(receiving: Receiving): Promise<ChatProblem | null> {
  const { ok, status, body } = await send(receiving.asked, receiving.signal);
  return ok && body ? showAnswer(body, receiving) : problemOf(status);
}

async function answer(asked: readonly ChatMessage[]): Promise<void> {
  const current = new AbortController();
  asking = current;
  const id = chat.id ?? String(Math.random());
  show({ id, messages: asked, status: "thinking", problem: null, isCut: false });
  // The phone can close the app before the answer comes.
  save();
  let problem: ChatProblem | null;
  try {
    problem = await receive({ asked, signal: current.signal });
  } catch (error) {
    // `fetch` rejects with a TypeError when no answer came or the connection broke.
    problem = error instanceof TypeError ? "offline" : "failed";
  }
  // Stopped, or another conversation has started.
  if (asking !== current) return;
  asking = null;
  // A broken answer goes, so asking again starts from the question.
  show({ status: "idle", problem, ...(problem ? { messages: asked } : {}) });
  save();
}

export function ask(text: string): void {
  const question = text.trim();
  if (asking || question === "" || isChatFull(chat)) return;
  // A question that got no answer is still last; the conversation has to alternate.
  const earlier =
    chat.messages.at(-1)?.role === "user" ? chat.messages.slice(0, -1) : chat.messages;
  void answer([...earlier, { role: "user", text: question }]);
}

export function askAgain(): void {
  if (!asking && chat.messages.at(-1)?.role === "user") void answer(chat.messages);
}

/** Keeps what has been written so far. */
export function stopAnswer(): void {
  if (!asking) return;
  asking.abort();
  asking = null;
  show({ status: "idle" });
  save();
}

export function startNewChat(): void {
  stopAnswer();
  show(EMPTY);
}

export function openChat(id: string): void {
  if (id === chat.id) return;
  stopAnswer();
  const messages = readMessages(id);
  // The app closed before the answer came, so it offers to ask again.
  const problem = messages.at(-1)?.role === "user" ? "failed" : null;
  show({ ...EMPTY, id: messages.length > 0 ? id : null, messages, problem });
}

/** Without saving it once more, unlike starting a new one. */
function leaveChat(): void {
  asking?.abort();
  asking = null;
  show(EMPTY);
}

export function forgetChat(id: string): void {
  if (id === chat.id) leaveChat();
  deleteSavedChats([id]);
}

export function forgetAllChats(): void {
  leaveChat();
  deleteAllSavedChats();
}
