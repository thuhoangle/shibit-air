// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startNewChat } from "#app/chat.ts";
import { ChatScreen } from "#app/screens/chat.tsx";
import { Nav } from "#app/ui/nav.tsx";
import { screenProps } from "#app/test/screen-props.ts";
import type { ChatEvent, ChatQuestion } from "#shared/chat.ts";

const questions: ChatQuestion[] = [];

beforeEach(() => {
  questions.length = 0;
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  act(startNewChat);
  cleanup();
  vi.unstubAllGlobals();
});

/** An answer the test writes line by line. */
function openAnswer() {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let signal: AbortSignal | null | undefined;
  const body = new ReadableStream<Uint8Array>({
    start: (given) => {
      controller = given;
    },
  });
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    questions.push(JSON.parse(String(init.body)));
    ({ signal } = init);
    return new Response(body);
  });
  const write = (text: string) =>
    act(async () => {
      controller?.enqueue(encoder.encode(text));
      await new Promise((resolve) => setTimeout(resolve));
    });
  return {
    write,
    tell: (event: ChatEvent) => write(`${JSON.stringify(event)}\n`),
    close: () =>
      act(async () => {
        controller?.close();
        await new Promise((resolve) => setTimeout(resolve));
      }),
    isStopped: () => signal?.aborted,
  };
}

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Câu hỏi" });
const button = (name: string) => screen.getByRole("button", { name });
const log = () => screen.getByRole("log").textContent;

async function send(text: string) {
  fireEvent.change(box(), { target: { value: text } });
  await act(async () => void fireEvent.keyDown(box(), { key: "Enter" }));
}

test("shows the answer as it is written, then sends the whole conversation next time", async () => {
  render(<ChatScreen {...screenProps()} />);
  const first = openAnswer();
  await send("Chào");
  expect(box().value).toBe("");
  expect(log()).toContain("Đang nghĩ…");
  await first.tell({ type: "reading-health" });
  expect(log()).toContain("Đang xem số của bạn…");
  // A line can arrive in two parts.
  await first.write('{"type":"text","te');
  await first.write('xt":"Chào "}\n');
  await first.tell({ type: "text", text: "bạn" });
  expect(log()).toContain("Chào bạn");
  await first.tell({ type: "done", isCut: false });

  openAnswer();
  await send("Khỏe không?");
  expect(questions[1]?.messages).toEqual([
    { role: "user", text: "Chào" },
    { role: "assistant", text: "Chào bạn" },
    { role: "user", text: "Khỏe không?" },
  ]);
});

test("a broken answer goes away, and the question can be asked again", async () => {
  render(<ChatScreen {...screenProps()} />);
  const broken = openAnswer();
  await send("Chào");
  await broken.tell({ type: "text", text: "Nửa câu" });
  await broken.close();
  expect(screen.getByRole("alert").textContent).toContain("Chưa trả lời được");
  expect(log()).not.toContain("Nửa câu");

  const again = openAnswer();
  await act(async () => void fireEvent.click(button("Thử lại")));
  await again.tell({ type: "text", text: "Đủ câu" });
  await again.tell({ type: "done", isCut: false });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(log()).toContain("Đủ câu");
  expect(questions[1]).toEqual(questions[0]);
});

test("stopping keeps what was written and ends the request", async () => {
  render(<ChatScreen {...screenProps()} />);
  const { tell, isStopped } = openAnswer();
  await send("Kể chuyện");
  await tell({ type: "text", text: "Ngày xưa" });
  fireEvent.click(button("Dừng"));
  expect(isStopped()).toBe(true);
  expect(log()).toContain("Ngày xưa");
  expect(button("Gửi")).toBeDefined();
});

test("says so when the key is missing", async () => {
  render(<ChatScreen {...screenProps()} />);
  vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
  await send("Chào");
  expect(screen.getByRole("alert").textContent).toContain("API key");
});

test("a new chat forgets the old one, even while it is being answered", async () => {
  render(<ChatScreen {...screenProps()} />);
  const { tell } = openAnswer();
  await send("Chào");
  fireEvent.click(button("Chat mới"));
  await tell({ type: "text", text: "Muộn rồi" });
  expect(screen.queryByRole("log")).toBeNull();
  expect(screen.getByText("Hỏi gì cũng được.")).toBeDefined();
});

const askButton = () => screen.getByRole("link", { name: /^Trò chuyện/ });

test("the button beside the tabs shows when an answer is on its way", async () => {
  render(
    <>
      <Nav path="/" />
      <ChatScreen {...screenProps()} />
    </>,
  );
  expect(askButton().getAttribute("href")).toBe("/tro-chuyen");
  expect(askButton().getAttribute("aria-label")).toBe("Trò chuyện");
  const { tell } = openAnswer();
  await send("Chào");
  expect(askButton().getAttribute("aria-label")).toBe("Trò chuyện, đang trả lời");
  await tell({ type: "text", text: "Chào bạn" });
  await tell({ type: "done", isCut: false });
  expect(askButton().getAttribute("aria-label")).toBe("Trò chuyện");
});
