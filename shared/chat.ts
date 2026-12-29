export type ChatMessage = { readonly role: "user" | "assistant"; readonly text: string };

export type ChatQuestion = {
  /** The whole conversation, because the server keeps none of it. It ends with a question. */
  readonly messages: readonly ChatMessage[];
  readonly timeZone: string;
};

export type ChatFailure =
  /** The key is missing or Claude does not accept it. */
  | "not-ready"
  /** Claude took the key and not the request, as when the credit has run out. */
  | "rejected"
  | "refused"
  | "busy"
  | "failed";

/** One line of the answer, which is sent as JSON lines. The last one is `done` or `failed`. */
export type ChatEvent =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "reading-health" }
  | { readonly type: "done"; readonly isCut: boolean }
  | { readonly type: "failed"; readonly reason: ChatFailure };

export const CHAT_LIMITS = { questionLength: 4000, messages: 60, bodyBytes: 256 * 1024 } as const;

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (input: unknown): Fields =>
  typeof input === "object" && input !== null ? (input as Fields) : {};

/** Questions and answers take turns, starting with a question. */
function parseMessage(input: unknown, index: number): ChatMessage | null {
  const { role, text } = fieldsOf(input);
  const expected = index % 2 === 0 ? "user" : "assistant";
  if (role !== expected || typeof text !== "string" || text.trim() === "") return null;
  if (expected === "user" && text.length > CHAT_LIMITS.questionLength) return null;
  return { role: expected, text };
}

export function parseChatQuestion(input: unknown): ChatQuestion | null {
  const { messages, timeZone } = fieldsOf(input);
  if (typeof timeZone !== "string" || !Array.isArray(messages)) return null;
  // An even number ends with an answer, or has nothing in it.
  if (messages.length % 2 === 0 || messages.length > CHAT_LIMITS.messages) return null;
  const parsed = messages.map(parseMessage).filter((message) => message !== null);
  return parsed.length === messages.length ? { messages: parsed, timeZone } : null;
}
