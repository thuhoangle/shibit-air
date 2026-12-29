// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Nav } from "#app/ui/nav.tsx";
import type { Path } from "#app/ui/router.ts";

afterEach(cleanup);

function openInTurn(...paths: readonly [Path, ...Path[]]) {
  const [first, ...rest] = paths;
  const { container, rerender } = render(<Nav path={first} />);
  for (const path of rest) rerender(<Nav path={path} />);
  const drop = container.querySelector<HTMLElement>(".tab-drop");
  return { column: drop?.style.getPropertyValue("--column"), className: drop?.className };
}

test("the highlight is on the open tab, without moving there first", () => {
  expect(openInTurn("/xu-huong")).toEqual({ column: "3", className: "tab-drop still" });
});

test("the highlight stretches towards the tab that was opened", () => {
  expect(openInTurn("/", "/cai-dat")).toEqual({ column: "5", className: "tab-drop right" });
  expect(openInTurn("/", "/cai-dat", "/giac-ngu")).toEqual({
    column: "1",
    className: "tab-drop left",
  });
});

test("the highlight stays on Hôm nay for the screens opened from it", () => {
  expect(openInTurn("/", "/chu-ky", "/canh-bao")).toEqual({
    column: "0",
    className: "tab-drop still",
  });
});

test("in the chat the highlight hides, then leaves from where it was", () => {
  expect(openInTurn("/xu-huong", "/tro-chuyen")).toEqual({
    column: "3",
    className: "tab-drop still away",
  });
  expect(openInTurn("/xu-huong", "/tro-chuyen", "/")).toEqual({
    column: "0",
    className: "tab-drop left",
  });
});
