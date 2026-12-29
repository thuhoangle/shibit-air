// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { deleteAllSavedChats, readMessages, saveChat } from "#app/chat-history.ts";

const chat = (text: string) => [{ role: "user", text }] as const;
const savedIds = () =>
  JSON.parse(localStorage.getItem("chats") ?? "[]").map(({ id }: { id: string }) => id);

afterEach(() => {
  vi.restoreAllMocks();
  deleteAllSavedChats();
});

test("keeps the newest 200", () => {
  for (let index = 0; index < 202; index += 1) saveChat(String(index), chat(`Câu ${index}`));
  expect(savedIds()).toHaveLength(200);
  expect(savedIds()[0]).toBe("201");
  expect(readMessages("1")).toEqual([]);
  expect(readMessages("2")).toHaveLength(1);
});

test("makes room by dropping the oldest when the browser is full", () => {
  saveChat("old", chat("a"));
  saveChat("newer", chat("b"));
  const { setItem } = Storage.prototype;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function set(
    this: Storage,
    key,
    value,
  ) {
    if (this.getItem("chat:old") !== null) throw new DOMException("full", "QuotaExceededError");
    setItem.call(this, key, value);
  });
  saveChat("newest", chat("c"));
  expect(savedIds()).toEqual(["newest", "newer"]);
  expect(readMessages("newest")).toHaveLength(1);
});

test("counts unreadable storage as empty", () => {
  localStorage.setItem("chat:broken", "[{");
  expect(readMessages("broken")).toEqual([]);
  localStorage.removeItem("chat:broken");
});
