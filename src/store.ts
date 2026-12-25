import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalDate } from "tinh-toan";
import type { AlertRule, Settings } from "#shared/settings.ts";
import type { Snapshot } from "#shared/snapshot.ts";

export type Loading =
  | { readonly status: "loading" }
  | { readonly status: "refused" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly snapshot: Snapshot };

export type Actions = {
  readonly saveSettings: (change: Partial<Settings>) => void;
  readonly logPeriod: (date: LocalDate) => void;
  readonly removePeriod: (date: LocalDate) => void;
  readonly saveFeelings: (date: LocalDate, names: readonly string[]) => void;
  readonly dismissAlert: (date: LocalDate, rule: AlertRule) => void;
  readonly restoreAlerts: (date: LocalDate) => void;
  readonly switchCalendar: (id: string, isOn: boolean) => void;
  readonly disconnectCalendar: (id: string) => void;
};

export type Store = {
  readonly state: Loading;
  /** True after a change could not be saved; the screen then shows the last saved values. */
  readonly saveFailed: boolean;
  readonly reload: () => void;
  readonly actions: Actions;
};

const SETTLE_MS = 400;
const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

async function loadSnapshot(): Promise<Loading> {
  try {
    const response = await fetch(
      `/api/snapshot?${new URLSearchParams({ timeZone: deviceTimeZone })}`,
    );
    if (response.status === 401 || response.status === 403) return { status: "refused" };
    if (!response.ok) return { status: "failed" };
    return { status: "ready", snapshot: (await response.json()) as Snapshot };
  } catch {
    return { status: "failed" };
  }
}

async function send(method: "PUT" | "DELETE", path: string, body?: unknown): Promise<boolean> {
  try {
    const response = await fetch(`/api/${path}`, {
      method,
      keepalive: true,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

type PendingSettings = {
  readonly settings: Settings;
  readonly timer: ReturnType<typeof setTimeout>;
};

/** A settings change still waiting to be sent is newer than what the server just answered. */
function withWaiting(loaded: Loading, waiting: PendingSettings | null): Loading {
  if (!waiting || loaded.status !== "ready") return loaded;
  return { ...loaded, snapshot: { ...loaded.snapshot, settings: waiting.settings } };
}

export function useStore(): Store {
  const [state, setState] = useState<Loading>({ status: "loading" });
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef<PendingSettings | null>(null);
  const reload = useCallback(() => {
    void loadSnapshot().then((loaded) => setState(withWaiting(loaded, pending.current)));
  }, []);

  const finish = useCallback(
    async (saving: Promise<boolean>) => {
      const saved = await saving;
      setSaveFailed(!saved);
      if (!saved) reload();
    },
    [reload],
  );
  const flushSettings = useCallback(() => {
    if (!pending.current) return;
    const { settings, timer } = pending.current;
    clearTimeout(timer);
    pending.current = null;
    void finish(send("PUT", "settings", settings));
  }, [finish]);

  useEffect(() => {
    reload();
    // iOS freezes a hidden app, so a change still waiting to be sent must leave now.
    const onVisibility = () => {
      if (document.visibilityState === "visible") reload();
      else flushSettings();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      flushSettings();
    };
  }, [reload, flushSettings]);

  const update = (change: (snapshot: Snapshot) => Partial<Snapshot>) =>
    setState((current) =>
      current.status === "ready"
        ? { ...current, snapshot: { ...current.snapshot, ...change(current.snapshot) } }
        : current,
    );

  const actions: Actions = {
    saveSettings: (change) => {
      if (state.status !== "ready") return;
      const settings = { ...(pending.current?.settings ?? state.snapshot.settings), ...change };
      update(() => ({ settings }));
      clearTimeout(pending.current?.timer);
      pending.current = { settings, timer: setTimeout(flushSettings, SETTLE_MS) };
    },
    logPeriod: (date) => {
      update(({ periodStarts }) => ({ periodStarts: [...periodStarts, date].toSorted() }));
      void finish(send("PUT", `cycle/periods/${date}`));
    },
    removePeriod: (date) => {
      update(({ periodStarts }) => ({ periodStarts: periodStarts.filter((day) => day !== date) }));
      void finish(send("DELETE", `cycle/periods/${date}`));
    },
    saveFeelings: (date, names) => {
      update(({ feelings }) => ({
        feelings: [...feelings.filter((entry) => entry.date !== date), { date, names }],
      }));
      void finish(send("PUT", `cycle/feelings/${date}`, names));
    },
    dismissAlert: (date, rule) => {
      update(({ dismissedAlerts }) => ({ dismissedAlerts: [...dismissedAlerts, { date, rule }] }));
      void finish(send("PUT", `alerts/${date}/${rule}`));
    },
    restoreAlerts: (date) => {
      update(({ dismissedAlerts }) => ({
        dismissedAlerts: dismissedAlerts.filter((alert) => alert.date !== date),
      }));
      void finish(send("DELETE", `alerts/${date}`));
    },
    switchCalendar: (id, isOn) => {
      update(({ calendars, busyTimes }) => ({
        calendars: calendars.map((item) => (item.id === id ? { ...item, isOn } : item)),
        busyTimes: isOn ? busyTimes : busyTimes.filter(({ sourceId }) => sourceId !== id),
      }));
      // The times of a calendar that was off are no longer stored, so they must be read again.
      void finish(send("PUT", `calendars/${id}`, { isOn })).then(reload);
    },
    disconnectCalendar: (id) => {
      update(({ calendars, busyTimes }) => ({
        calendars: calendars.filter((item) => item.id !== id),
        busyTimes: busyTimes.filter(({ sourceId }) => sourceId !== id),
      }));
      void finish(send("DELETE", `calendars/${id}`));
    },
  };
  return { state, saveFailed, reload, actions };
}
