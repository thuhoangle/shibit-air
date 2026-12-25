// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Sentence } from "#app/derive/sentence.ts";
import { MessageView } from "#app/ui/message.tsx";

const NIGHT: Sentence = ["Đêm qua bạn ngủ ", { pill: "6 giờ", tone: "sleep" }, "."];
const NO_NIGHT: Sentence = ["Đêm qua không có số."];
const EASY: Sentence = ["Hôm nay đi nhẹ thôi."];
const STEPS: Sentence = ["Bước chân đã đủ."];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const held = () => [...document.querySelectorAll(".held")].map(({ textContent }) => textContent);

test("keeps room for each whole message shown, not for each of its sentences", () => {
  const { rerender } = render(<MessageView message={[NIGHT, EASY]} />);
  expect(held()).toEqual([]);
  rerender(<MessageView message={[NO_NIGHT, STEPS]} />);
  expect(held()).toEqual(["Đêm qua bạn ngủ 6 giờ.Hôm nay đi nhẹ thôi."]);
  expect(document.querySelectorAll(".held:not([aria-hidden=true][inert])")).toHaveLength(0);
  rerender(<MessageView message={[NIGHT, EASY]} />);
  expect(held()).toEqual(["Đêm qua không có số.Bước chân đã đủ."]);
});

test("gives the room back when the app is hidden, then holds the message left on screen", () => {
  const { rerender } = render(<MessageView message={[NIGHT, EASY]} />);
  rerender(<MessageView message={[NO_NIGHT, STEPS]} />);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  expect(held()).toEqual([]);
  rerender(<MessageView message={[NIGHT, EASY]} />);
  expect(held()).toEqual(["Đêm qua không có số.Bước chân đã đủ."]);
});
