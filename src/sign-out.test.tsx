// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SettingsScreen } from "#app/screens/settings.tsx";
import { SignOut } from "#app/screens/settings/sign-out.tsx";
import { useSignedOutElsewhere } from "#app/sign-out.ts";
import { screenProps } from "#app/test/screen-props.ts";

const FAILED = "Chưa đăng xuất được. Thử lại nhé.";
const ENDPOINT = "https://web.push.apple.com/invented";
const replace = vi.fn();
const reload = vi.fn();
const asked: { readonly target: string; readonly body: unknown }[] = [];

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal("location", { ...window.location, replace, reload });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

type Answer = (target: string) => Response | Promise<Response>;

function press(answer: Answer) {
  vi.stubGlobal("fetch", async (path: string, { method, body }: RequestInit) => {
    const target = `${method} ${path}`;
    asked.push({ target, body: typeof body === "string" ? JSON.parse(body) : null });
    return answer(target);
  });
  render(<SignOut />);
  fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));
}

const always = (status: number) => () => new Response(null, { status });
const targets = () => asked.map(({ target }) => target);

/** A phone that already gets notices. */
function givePhoneNotices(): void {
  const subscription = { endpoint: ENDPOINT, toJSON: () => ({ keys: { p256dh: "p", auth: "a" } }) };
  const registration = { pushManager: { getSubscription: async () => subscription } };
  vi.stubGlobal("PushManager", vi.fn());
  vi.stubGlobal("Notification", { permission: "granted" });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => registration },
  });
}

test.each([204, 401])("leaves the numbers behind once the server answers %i", async (status) => {
  press(always(status));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  expect(targets()).toEqual(["DELETE /api/session"]);
  expect(screen.queryByText(FAILED)).toBeNull();
});

test.each<[string, Answer]>([
  ["the server fails", always(500)],
  ["there is no network", () => Promise.reject(new TypeError("offline"))],
])("says the person is still signed in when %s", async (_, answer) => {
  press(answer);
  expect(await screen.findByText(FAILED)).toBeTruthy();
  expect(replace).not.toHaveBeenCalled();
});

test("switches this phone's notices off on the server before the session ends", async () => {
  givePhoneNotices();
  press(always(204));
  await waitFor(() => expect(replace).toHaveBeenCalled());
  expect(targets()).toEqual(["PUT /api/push", "DELETE /api/session"]);
  const switches = { bedtime: false, body: false };
  expect(asked[0]?.body).toMatchObject({ endpoint: ENDPOINT, switches });
});

test("does not sign out while notices would keep coming", async () => {
  givePhoneNotices();
  press((target) => new Response(null, { status: target === "PUT /api/push" ? 500 : 204 }));
  expect(await screen.findByText(FAILED)).toBeTruthy();
  expect(targets()).toEqual(["PUT /api/push"]);
});

test("clears the numbers in another open tab", async () => {
  renderHook(() => useSignedOutElsewhere());
  press(always(204));
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(2));
});

const show = (persisted: boolean) =>
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));

test("loads again when Back brings a kept page to life, and only then", () => {
  renderHook(() => useSignedOutElsewhere());
  show(false);
  expect(reload).not.toHaveBeenCalled();
  show(true);
  expect(reload).toHaveBeenCalledOnce();
});

test("is offered in Settings, but not on the sample", () => {
  const { unmount } = render(<SettingsScreen {...screenProps({ source: "real" })} />);
  expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeTruthy();
  unmount();
  render(<SettingsScreen {...screenProps()} />);
  expect(screen.queryByRole("button", { name: "Đăng xuất" })).toBeNull();
});
