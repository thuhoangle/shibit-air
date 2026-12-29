import { useSyncExternalStore } from "react";
import type { ChatMessage } from "#shared/chat.ts";

/** Kept in this browser only. The oldest conversation goes when there are more. */
const MOST_KEPT = 200;
const LIST_KEY = "chats";
const messagesKey = (id: string): string => `chat:${id}`;

export type SavedChat = {
  readonly id: string;
  /** The first question. */
  readonly title: string;
  readonly savedAt: number;
};

/** What is stored could be cut off or gone, which then counts as nothing stored. */
function read<Stored>(key: string): readonly Stored[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

let saved = read<SavedChat>(LIST_KEY);
const listeners = new Set<() => void>();

function refresh(): void {
  saved = read<SavedChat>(LIST_KEY);
  for (const listener of listeners) listener();
}

// Another tab changed the list.
window.addEventListener("storage", refresh);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Newest first. */
export const useSavedChats = (): readonly SavedChat[] =>
  useSyncExternalStore(subscribe, () => saved);

function write(list: readonly SavedChat[], id: string, messages: readonly ChatMessage[]): boolean {
  try {
    localStorage.setItem(messagesKey(id), JSON.stringify(messages));
    localStorage.setItem(LIST_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function saveChat(id: string, messages: readonly ChatMessage[]): void {
  const title = messages[0]?.text.slice(0, 100) ?? "";
  const others = read<SavedChat>(LIST_KEY).filter((chat) => chat.id !== id);
  const list = [{ id, title, savedAt: Date.now() }, ...others];
  const dropOldest = () => {
    const oldest = list.pop();
    if (oldest) localStorage.removeItem(messagesKey(oldest.id));
  };
  while (list.length > MOST_KEPT) dropOldest();
  // The browser gives a site a few megabytes, so long conversations can fill it before the limit.
  while (!write(list, id, messages) && list.length > 1) dropOldest();
  refresh();
}

export const readMessages = (id: string): readonly ChatMessage[] =>
  read<ChatMessage>(messagesKey(id));

export function deleteSavedChats(ids: readonly string[]): void {
  const left = read<SavedChat>(LIST_KEY).filter(({ id }) => !ids.includes(id));
  localStorage.setItem(LIST_KEY, JSON.stringify(left));
  for (const id of ids) localStorage.removeItem(messagesKey(id));
  refresh();
}

export const deleteAllSavedChats = (): void =>
  deleteSavedChats(read<SavedChat>(LIST_KEY).map(({ id }) => id));
