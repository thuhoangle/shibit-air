// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { MoveBlock } from "#app/screens/today/move-block.tsx";
import { screenProps } from "#app/test/screen-props.ts";

afterEach(cleanup);

test("groups the digits of a week over a thousand minutes", () => {
  const activeMinutes = [{ date: "2026-12-25" as const, value: 1490 }];
  render(<MoveBlock health={screenProps({ activeMinutes }).health} />);
  expect(screen.getByText("1.490 phút")).toBeTruthy();
});
