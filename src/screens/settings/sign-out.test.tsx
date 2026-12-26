// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SettingsScreen } from "#app/screens/settings.tsx";
import { SignOut } from "#app/screens/settings/sign-out.tsx";
import { screenProps } from "#app/test/screen-props.ts";

const FAILED = "Chưa đăng xuất được. Thử lại nhé.";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function press(answer: () => Promise<Response>) {
  const replace = vi.fn();
  const ask = vi.fn(answer);
  vi.stubGlobal("fetch", ask);
  vi.stubGlobal("location", { ...window.location, replace });
  render(<SignOut />);
  fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));
  return { replace, ask };
}

test.each([204, 401])("leaves the numbers behind once the server answers %i", async (status) => {
  const { replace, ask } = press(async () => new Response(null, { status }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  expect(ask).toHaveBeenCalledWith("/api/session", { method: "DELETE" });
  expect(screen.queryByText(FAILED)).toBeNull();
});

test.each([
  ["the server fails", async () => new Response(null, { status: 500 })],
  ["there is no network", () => Promise.reject(new TypeError("offline"))],
])("says the person is still signed in when %s", async (_, answer) => {
  const { replace } = press(answer);
  expect(await screen.findByText(FAILED)).toBeTruthy();
  expect(replace).not.toHaveBeenCalled();
});

test("is offered in Settings, but not on the sample", () => {
  const { unmount } = render(<SettingsScreen {...screenProps({ source: "real" })} />);
  expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeTruthy();
  unmount();
  render(<SettingsScreen {...screenProps()} />);
  expect(screen.queryByRole("button", { name: "Đăng xuất" })).toBeNull();
});
