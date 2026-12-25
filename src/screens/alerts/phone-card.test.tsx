// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { usePhoneTimeZone } from "#app/push.ts";
import { PhoneCard } from "#app/screens/alerts/phone-card.tsx";
import type { PushState } from "#shared/push.ts";

const ENDPOINT = "https://web.push.apple.com/phone-1";
const requestPermission = vi.fn<() => Promise<NotificationPermission>>();
let permission: NotificationPermission = "default";
let subscription: object | null = null;
let state: PushState;
let saved: unknown[] = [];
let isRefused = false;
let isOffline = false;

const address = {
  endpoint: ENDPOINT,
  toJSON: () => ({ keys: { p256dh: "p", auth: "a" } }),
};

beforeEach(() => {
  permission = "default";
  subscription = null;
  saved = [];
  isRefused = false;
  isOffline = false;
  state = { publicKey: "key", devices: [] };
  requestPermission.mockImplementation(async () => (permission = "granted"));
  const pushManager = {
    getSubscription: async () => subscription,
    subscribe: async () => (subscription = address),
  };
  const registration = { pushManager };
  vi.stubGlobal("PushManager", vi.fn());
  vi.stubGlobal("Notification", {
    get permission() {
      return permission;
    },
    requestPermission,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: async () => registration,
      register: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
    },
  });
  vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
    if (isOffline) throw new TypeError("no network");
    if (init?.method !== "PUT") return Response.json(state);
    saved.push(JSON.parse(String(init.body)));
    return new Response(null, { status: isRefused ? 500 : 204 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

const bedtime = () => screen.getByRole("switch", { name: /Giờ ngủ tối nay/ });
const checked = () => bedtime().getAttribute("aria-checked");
const whenReady = () =>
  waitFor(() => expect(bedtime().getAttribute("aria-disabled")).toBe("false"));

test("asks for permission only when a switch is turned on, and saves only that one", async () => {
  render(<PhoneCard />);
  await whenReady();
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(bedtime());
  await waitFor(() => expect(checked()).toBe("true"));
  expect(saved).toMatchObject([{ endpoint: ENDPOINT, switches: { bedtime: true, body: false } }]);
});

test("turning the last switch off tells the server", async () => {
  permission = "granted";
  subscription = address;
  state = { ...state, devices: [{ endpoint: ENDPOINT, switches: { bedtime: true, body: false } }] };
  render(<PhoneCard />);
  await waitFor(() => expect(checked()).toBe("true"));
  fireEvent.click(bedtime());
  await waitFor(() => expect(checked()).toBe("false"));
  expect(saved).toMatchObject([{ switches: { bedtime: false, body: false } }]);
});

test("a tap reads the switches again after they could not be read", async () => {
  isOffline = true;
  render(<PhoneCard />);
  expect(await screen.findByText(/Chưa xem được/)).toBeTruthy();
  isOffline = false;
  fireEvent.click(bedtime());
  await waitFor(() => expect(screen.queryByText(/Chưa xem được/)).toBeNull());
  expect(requestPermission).not.toHaveBeenCalled();
});

test("tells the server where the phone is each time the app opens", async () => {
  permission = "granted";
  subscription = address;
  renderHook(usePhoneTimeZone);
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  await waitFor(() => expect(saved).toEqual([{ endpoint: ENDPOINT, timeZone }]));
  document.dispatchEvent(new Event("visibilitychange"));
  await waitFor(() => expect(saved).toHaveLength(2));
});

test("stays off and says why when iPhone blocks it", async () => {
  requestPermission.mockImplementation(async () => (permission = "denied"));
  render(<PhoneCard />);
  await whenReady();
  fireEvent.click(bedtime());
  expect(await screen.findByText(/iPhone đang chặn/)).toBeTruthy();
  expect(checked()).toBe("false");
  expect(saved).toEqual([]);
});

test("the page keeps its height when the problem line goes away", async () => {
  requestPermission.mockImplementation(async () => (permission = "denied"));
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.querySelector(".phone-problem")?.textContent ? 571 : 500;
  });
  const { container } = render(
    <div className="cards">
      <PhoneCard />
    </div>,
  );
  await whenReady();
  fireEvent.click(bedtime());
  await screen.findByText(/iPhone đang chặn/);
  await whenReady();
  requestPermission.mockImplementation(async () => (permission = "granted"));
  fireEvent.click(bedtime());
  await waitFor(() => expect(checked()).toBe("true"));
  expect(screen.queryByText(/iPhone đang chặn/)).toBeNull();
  expect(container.querySelector<HTMLElement>(".cards")?.style.minHeight).toBe("571px");
});

test("stays off when the server does not save it", async () => {
  isRefused = true;
  render(<PhoneCard />);
  await whenReady();
  fireEvent.click(bedtime());
  expect(await screen.findByText(/Chưa đổi được/)).toBeTruthy();
  expect(checked()).toBe("false");
});

test("explains how to install the app where notifications do not exist", async () => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  render(<PhoneCard />);
  expect(await screen.findByText(/thêm app ra màn hình chính/)).toBeTruthy();
  fireEvent.click(bedtime());
  expect(requestPermission).not.toHaveBeenCalled();
});
