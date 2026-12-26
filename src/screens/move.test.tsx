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

const goalLabelSide = () => screen.getByText("Đủ 8.000").getAttribute("text-anchor");
const walkedAt = (hour: number, lastHour: number, steps = 9000) => {
  const hours = Array.from({ length: 24 }, (_, index) => {
    if (index > lastHour) return null;
    return index === hour ? steps : 0;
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

test.each([8100, 8800])("the goal label goes under the line of a late day at %i steps", (steps) => {
  const { container } = render(<MoveScreen {...walkedAt(6, 21, steps)} />);
  const line = /^M0 ([\d.]+)/.exec(container.querySelector(".step-goal")?.getAttribute("d") ?? "");
  expect(Number(screen.getByText("Đủ 8.000").getAttribute("y"))).toBeGreaterThan(Number(line?.[1]));
});

test("the goal label stays above its line when a late day is far past the goal", () => {
  render(<MoveScreen {...walkedAt(6, 21, 20_000)} />);
  expect(goalLabelSide()).toBe("end");
});

test("without the steps of each hour, whole days are drawn and can be chosen", () => {
  const steps = [
    { date: "2026-12-23", value: 9200 },
    { date: "2026-12-25", value: 3000 },
  ];
  render(<MoveScreen {...screenProps({ hourlySteps: null, steps })} />);
  const day = screen.getByRole("button", { name: "Thứ Tư 23/12, 9.200 bước" });
  fireEvent.click(day);
  expect(day.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(day);
  expect(day.getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText("1 trên 2 ngày đủ 8.000 bước")).toBeTruthy();
});
