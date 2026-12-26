// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { SettingsScreen } from "#app/screens/settings.tsx";
import { screenProps } from "#app/test/screen-props.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const realProps = (change: Partial<Snapshot> = {}) => screenProps({ source: "real", ...change });

beforeEach(() => window.history.replaceState(null, "", "/"));
afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });
function press(name: string) {
  button(name).focus();
  fireEvent.click(button(name));
}
const preview = (name: string) => screen.getByRole("switch", { name }).textContent;

test("keeping a calendar returns the focus to the button that asked", () => {
  render(<SettingsScreen {...realProps()} />);
  expect(document.activeElement).toBe(document.body);
  press("Ngắt Lịch cá nhân");
  expect(document.activeElement).toBe(button("Giữ lại"));
  press("Giữ lại");
  expect(document.activeElement).toBe(button("Ngắt Lịch cá nhân"));
});

test("the previews show no cycle day before a period is logged", () => {
  render(<SettingsScreen {...realProps({ periodStarts: [] })} />);
  expect(preview("Chu kỳ, lời nhắn")).toBe("HRV hơi thấp.Lời nhắn");
  expect(preview("Chu kỳ, thẻ riêng")).toBe("Chưa ghi kỳThẻ riêng");
});

test("the previews show the real cycle day", () => {
  render(<SettingsScreen {...realProps()} />);
  expect(preview("Chu kỳ, lời nhắn")).toBe("HRV hơi thấp, lại đang ngày 19.Lời nhắn");
  expect(preview("Chu kỳ, thẻ riêng")).toBe("Ngày 19Thẻ riêng");
});

test("the connection notice does not link to the screen it is on", () => {
  render(<SettingsScreen {...realProps({ healthConnection: { status: "never-connected" } })} />);
  const notice = screen.getByText("Chưa liên kết Google Health. Bấm Liên kết ở cuối màn này.");
  expect(notice.closest("a")).toBeNull();
  expect(screen.getByRole("link", { name: "Liên kết Google Health" })).toBeTruthy();
});
