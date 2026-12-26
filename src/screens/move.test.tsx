// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { MoveScreen } from "#app/screens/move.tsx";
import { screenProps } from "#app/test/screen-props.ts";
import { createSample } from "#shared/sample.ts";

afterEach(cleanup);

test("choosing an hour shows its steps, choosing it again goes back", () => {
  render(<MoveScreen {...screenProps()} />);
  const hour = screen.getByRole("button", { name: "9 giờ, đi 380 bước" });
  fireEvent.click(hour);
  expect(screen.getByText("Tới 10:00 được 2.050 bước.")).toBeTruthy();
  fireEvent.click(hour);
  expect(screen.getByText(/Đường chấm là nhịp thường ngày/)).toBeTruthy();
});

const goalLabelSide = () => screen.getByText("Đủ 8.000").getAttribute("text-anchor") ?? "start";
const walkedAt = (hour: number, lastHour: number) => {
  const hours = Array.from({ length: 24 }, (_, index) => {
    if (index > lastHour) return null;
    return index === hour ? 9000 : 0;
  });
  const past = (createSample().hourlySteps ?? []).slice(0, -1);
  return screenProps({ hourlySteps: [...past, { date: "2026-12-25", hours }] });
};

test.each([
  ["early", walkedAt(6, 14), "end"],
  ["in the only hour so far", walkedAt(6, 6), "end"],
  ["later in the day", walkedAt(11, 14), "start"],
  ["not yet", screenProps(), "start"],
])("the goal label keeps clear of the line when the goal is met %s", (_, props, side) => {
  render(<MoveScreen {...props} />);
  expect(goalLabelSide()).toBe(side);
});
