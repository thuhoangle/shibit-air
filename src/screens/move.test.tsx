// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { MoveScreen } from "#app/screens/move.tsx";
import { screenProps } from "#app/test/screen-props.ts";

afterEach(cleanup);

test("choosing an hour shows its steps, choosing it again goes back", () => {
  render(<MoveScreen {...screenProps()} />);
  const hour = screen.getByRole("button", { name: "9 giờ, đi 380 bước" });
  fireEvent.click(hour);
  expect(screen.getByText("Tới 10:00 được 2.050 bước.")).toBeTruthy();
  fireEvent.click(hour);
  expect(screen.getByText(/Đường chấm là nhịp thường ngày/)).toBeTruthy();
});
