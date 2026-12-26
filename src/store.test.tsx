// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { useStore } from "#app/store.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const DAY_BEFORE = "2026-12-24";

type Request = {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly answer: (response: Response) => Promise<void>;
  readonly fail: () => Promise<void>;
};
let requests: Request[] = [];

function openRequest(method: string, path: string): Request {
  const found = requests.find((request) => request.method === method && request.path === path);
  if (!found) throw new Error(`No open ${method} ${path}`);
  requests = requests.filter((request) => request !== found);
  return found;
}

const real = (change: Partial<Snapshot> = {}): Snapshot => ({
  ...createSample(),
  source: "real",
  periodStarts: [],
  feelings: [],
  ...change,
});
const read = () => openRequest("GET", "snapshot");
const load = (change: Partial<Snapshot> = {}) => read().answer(Response.json(real(change)));
const saved = () => new Response(null, { status: 204 });
const returnToApp = () => act(() => document.dispatchEvent(new Event("visibilitychange")));

beforeEach(() => {
  window.scrollTo = () => {};
  requests = [];
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const { promise, resolve, reject } = Promise.withResolvers<Response>();
    requests.push({
      method: init?.method ?? "GET",
      path: url.replace("/api/", "").replace(/\?.*/, ""),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      answer: (response) => act(async () => resolve(response)),
      fail: () => act(async () => reject(new TypeError("offline"))),
    });
    return promise;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tired = () => screen.getByRole("button", { name: "Mệt" });

async function openStore(change: Partial<Snapshot> = {}) {
  const { result } = renderHook(useStore);
  await load(change);
  return {
    store: () => result.current,
    shown: () => {
      const { state } = result.current;
      if (state.status !== "ready") throw new Error(`The store is ${state.status}`);
      return state.snapshot;
    },
  };
}

test("a reload that began before a save does not bring the old values back", async () => {
  vi.useFakeTimers();
  const { store, shown } = await openStore();
  returnToApp();
  const early = read();
  act(() => store().actions.logPeriod(TODAY));
  act(() => store().actions.saveSettings({ targetMinutes: 480 }));
  act(() => vi.advanceTimersByTime(400));
  await openRequest("PUT", `cycle/periods/${TODAY}`).answer(saved());
  await openRequest("PUT", "settings").answer(saved());
  await early.answer(Response.json(real()));
  expect(shown()).toMatchObject({ periodStarts: [TODAY], settings: { targetMinutes: 480 } });

  const settings = { ...real().settings, targetMinutes: 480 };
  await load({ periodStarts: [TODAY], settings });
  expect(requests).toEqual([]);
  act(() => store().actions.saveSettings({ cycleInMessage: false }));
  act(() => vi.advanceTimersByTime(400));
  expect(openRequest("PUT", "settings").body).toEqual({ ...settings, cycleInMessage: false });
});

test("a reload that lands while a save is open keeps the change", async () => {
  const { store, shown } = await openStore();
  act(() => store().actions.logPeriod(TODAY));
  returnToApp();
  await load({ periodStarts: [TODAY] });
  expect(shown().periodStarts).toEqual([TODAY]);
  await openRequest("PUT", `cycle/periods/${TODAY}`).answer(saved());
  expect(shown().periodStarts).toEqual([TODAY]);
});

test("a settings change waiting to be sent survives a reload", async () => {
  vi.useFakeTimers();
  const { store, shown } = await openStore();
  act(() => store().actions.saveSettings({ targetMinutes: 480 }));
  returnToApp();
  await load();
  expect(shown().settings.targetMinutes).toBe(480);
});

test("an older reload cannot replace the answer of a newer one", async () => {
  const { shown } = await openStore();
  returnToApp();
  const older = read();
  returnToApp();
  await load({ periodStarts: [TODAY] });
  await older.answer(Response.json(real()));
  expect(shown().periodStarts).toEqual([TODAY]);
});

test("changes keep their order when their saves finish the other way round", async () => {
  const { store, shown } = await openStore();
  act(() => store().actions.saveFeelings(TODAY, ["Mệt"]));
  act(() => store().actions.saveFeelings(TODAY, []));
  const first = openRequest("PUT", `cycle/feelings/${TODAY}`);
  await openRequest("PUT", `cycle/feelings/${TODAY}`).answer(saved());
  await first.answer(saved());
  expect(shown().feelings).toEqual([{ date: TODAY, names: [] }]);
});

test("a failed save undoes only its own change, even without a network", async () => {
  const { store, shown } = await openStore();
  act(() => store().actions.logPeriod(TODAY));
  act(() => store().actions.saveFeelings(DAY_BEFORE, ["Mệt"]));
  await openRequest("PUT", `cycle/periods/${TODAY}`).fail();
  await read().fail();
  expect(shown().periodStarts).toEqual([]);
  expect(shown().feelings).toEqual([{ date: DAY_BEFORE, names: ["Mệt"] }]);
  expect(store().saveFailed).toBe(true);
});

test("someone who lost access no longer sees the numbers", async () => {
  const { store } = await openStore();
  act(() => store().actions.logPeriod(TODAY));
  returnToApp();
  await read().answer(new Response(null, { status: 403 }));
  await openRequest("PUT", `cycle/periods/${TODAY}`).answer(saved());
  expect(store().state.status).toBe("refused");
});

test("an older reload does not bring the numbers back after access was refused", async () => {
  const { store } = await openStore();
  returnToApp();
  const older = read();
  returnToApp();
  await read().answer(new Response(null, { status: 403 }));
  await older.answer(Response.json(real()));
  expect(store().state.status).toBe("refused");
});

test("a calendar switched on without its times being read is not taken as free", async () => {
  const [calendar] = createSample().calendars;
  if (!calendar) throw new Error("The sample has no calendar");
  const { store, shown } = await openStore({ calendars: [{ ...calendar, isOn: false }] });
  act(() => store().actions.switchCalendar(calendar.id, true));
  await openRequest("PUT", `calendars/${calendar.id}`).answer(saved());
  await read().fail();
  expect(shown().calendars).toEqual([
    { ...calendar, isOn: true, connection: { status: "failing", lastSyncAt: null } },
  ]);
});

test("the screen stays and says so when a save and the reload after it both fail", async () => {
  window.history.replaceState(null, "", "/chu-ky");
  render(<App />);
  await load();
  fireEvent.click(tired());
  expect(tired().getAttribute("aria-pressed")).toBe("true");
  await openRequest("PUT", `cycle/feelings/${TODAY}`).fail();
  await read().fail();
  expect(tired().getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByRole("alert").textContent).toContain("Chưa lưu được.");
});

const offline = "Đang mất mạng";
const problem = (name: string) => screen.queryByRole("heading", { name });

test("offline keeps the numbers, says how old they are and updates when back", async () => {
  render(<App />);
  await load();
  returnToApp();
  await read().fail();
  expect(problem(offline)).toBeTruthy();
  expect(screen.getByText(/^Bạn đang xem số lưu lúc 14:12 hôm nay\./)).toBeTruthy();
  expect(screen.getByText(/tới 14:12 còn/)).toBeTruthy();
  act(() => window.dispatchEvent(new Event("online")));
  await load();
  expect(problem(offline)).toBeNull();
  const ignore = "[aria-hidden=true], [aria-hidden=true] *";
  expect(screen.queryByText(/tới 14:12 còn/, { ignore })).toBeNull();
});

test("offline tries again by itself, and stops once it has numbers", async () => {
  vi.useFakeTimers();
  render(<App />);
  await read().fail();
  expect(screen.getByText(/^Đang mất mạng\./)).toBeTruthy();
  act(() => vi.advanceTimersByTime(30_000));
  await load();
  act(() => vi.advanceTimersByTime(120_000));
  expect(requests).toHaveLength(0);
});

test("a server error is not called a lost network", async () => {
  render(<App />);
  await load();
  returnToApp();
  await read().answer(new Response(null, { status: 500 }));
  expect(problem("Chưa lấy được số mới")).toBeTruthy();
  expect(problem(offline)).toBeNull();
});

const signInLink = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

test("someone who is not signed in is asked to, and not told they lost access", async () => {
  render(<App />);
  await read().answer(new Response(null, { status: 401 }));
  expect(screen.queryByText(/chưa được mời/)).toBeNull();
  expect(screen.getByText("Đăng nhập để xem số của bạn.")).toBeTruthy();
  expect(signInLink("Đăng nhập bằng Google")).toBe("/api/login");
});

test.each([
  ["not-ready", "App chưa sẵn sàng để đăng nhập.", "Đăng nhập bằng Google"],
  ["unfinished", "Chưa đăng nhập được. Thử lại nhé.", "Đăng nhập bằng Google"],
  ["not-invited", "Tài khoản này chưa được mời vào app.", "Chọn tài khoản khác"],
  ["something-else", "Đăng nhập để xem số của bạn.", "Đăng nhập bằng Google"],
])("a sign-in that ended with %s says why", async (failure, words, button) => {
  window.history.replaceState(null, "", `/?dang-nhap=${failure}`);
  render(<App />);
  await read().answer(new Response(null, { status: 401 }));
  window.history.replaceState(null, "", "/");
  expect(screen.getByText(words)).toBeTruthy();
  expect(signInLink(button)).toBe("/api/login");
});

test("someone who is no longer invited can pick another account", async () => {
  render(<App />);
  await read().answer(new Response(null, { status: 403 }));
  expect(signInLink("Chọn tài khoản khác")).toBe("/api/login");
});

test("an expired app sign-in keeps the numbers and asks to sign in again", async () => {
  render(<App />);
  await load();
  returnToApp();
  await read().answer(new Response(null, { status: 401 }));
  expect(problem("App đã hết hạn đăng nhập")).toBeTruthy();
  expect(signInLink("Đăng nhập lại")).toBe("/api/login");
});
