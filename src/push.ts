import { useCallback, useEffect, useState } from "react";
import {
  type NoticeKind,
  type NoticeSwitches,
  type PushDevice,
  type PushState,
} from "#shared/push.ts";

const UNSUBSCRIBE_MS = 1_000;
const ALL_OFF: NoticeSwitches = { bedtime: false, body: false };

export type PushProblem = "not-installed" | "not-ready" | "not-loaded" | "denied" | "failed";

export type Push = {
  readonly status: "loading" | "ready" | "unavailable" | "failed";
  readonly switches: NoticeSwitches;
  readonly problem: PushProblem | null;
  readonly isBusy: boolean;
  readonly flip: (kind: NoticeKind) => void;
};

type View = Pick<Push, "status" | "switches" | "problem"> & { readonly publicKey: string | null };

const START: View = { status: "loading", switches: ALL_OFF, problem: null, publicKey: null };

/** iOS offers these only to an app opened from the Home Screen. */
const canReceive = () => "serviceWorker" in navigator && "PushManager" in window;

async function currentSubscription(): Promise<PushSubscription | null> {
  if (Notification.permission !== "granted") return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function readView(): Promise<View> {
  if (!canReceive()) return { ...START, status: "unavailable", problem: "not-installed" };
  const [response, subscription] = await Promise.all([fetch("/api/push"), currentSubscription()]);
  if (!response.ok) throw new Error(`push settings ${response.status}`);
  const { publicKey, devices } = (await response.json()) as PushState;
  if (publicKey === null) return { ...START, status: "unavailable", problem: "not-ready" };
  const own = devices.find(({ endpoint }) => endpoint === subscription?.endpoint);
  const problem = Notification.permission === "denied" ? "denied" : null;
  return { status: "ready", switches: own?.switches ?? ALL_OFF, problem, publicKey };
}

const put = (path: string, body: unknown) =>
  fetch(`/api/${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

async function subscribe(publicKey: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
}

function describe(subscription: PushSubscription, switches: NoticeSwitches): PushDevice {
  const { keys = {} } = subscription.toJSON();
  return {
    endpoint: subscription.endpoint,
    p256dh: keys["p256dh"] ?? "",
    auth: keys["auth"] ?? "",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    switches,
  };
}

async function save(publicKey: string, switches: NoticeSwitches): Promise<void> {
  const subscription = (await currentSubscription()) ?? (await subscribe(publicKey));
  const response = await put("push", describe(subscription, switches));
  if (!response.ok) throw new Error(`push settings ${response.status}`);
}

/** Someone who signs out on a phone must not keep getting notices there. */
export async function stopPhoneNotices(): Promise<void> {
  const subscription = canReceive() ? await currentSubscription() : null;
  if (!subscription) return;
  const { status } = await put("push", describe(subscription, ALL_OFF));
  // A refusal must not keep the person signed in: the server has no such phone, or no session.
  if (status >= 500) throw new Error(`push settings ${status}`);
  // After an expired session only this stops the notices: Apple then refuses the address.
  await Promise.race([
    subscription.unsubscribe().catch(() => false),
    new Promise((resolve) => setTimeout(resolve, UNSUBSCRIBE_MS)),
  ]);
}

async function tellTimeZone(): Promise<void> {
  if (!canReceive()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  await put("push/time-zone", { endpoint: subscription.endpoint, timeZone });
}

/** Tells the server where this phone is each time the app opens, so notices follow its clock. */
export function usePhoneTimeZone(): void {
  useEffect(() => {
    const tell = () => {
      // Without a network the next opening tries again.
      if (document.visibilityState === "visible") tellTimeZone().catch(() => undefined);
    };
    tell();
    document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  }, []);
}

/** The notification switches of this phone. */
export function usePush(): Push {
  const [view, setView] = useState(START);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(
    () =>
      readView()
        .catch((): View => ({ ...START, status: "failed", problem: "not-loaded" }))
        .then(setView),
    [],
  );
  const isFailed = view.status === "failed";
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!isFailed) return;
    const again = () => void load();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [isFailed, load]);

  const flip = useCallback(
    async (kind: NoticeKind) => {
      if (isFailed) return load();
      const { publicKey, switches } = view;
      if (publicKey === null || isBusy) return;
      setIsBusy(true);
      try {
        // iOS accepts the question only as the first thing a tap leads to.
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setView({ ...view, problem: permission === "denied" ? "denied" : null });
          return;
        }
        const next = { ...switches, [kind]: !switches[kind] };
        await save(publicKey, next);
        setView({ ...view, switches: next, problem: null });
      } catch {
        setView({ ...view, problem: "failed" });
      } finally {
        setIsBusy(false);
      }
    },
    [view, isBusy, isFailed, load],
  );
  return { ...view, isBusy, flip: (kind) => void flip(kind) };
}
