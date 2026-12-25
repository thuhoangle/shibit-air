import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalDate } from "tinh-toan";
import type { MissedRead } from "#app/derive/health.ts";
import type { AlertRule, Settings } from "#shared/settings.ts";
import type { Snapshot } from "#shared/snapshot.ts";

export type Loading =
  | { readonly status: "loading" }
  | { readonly status: "refused" }
  | { readonly status: MissedRead }
  | {
      readonly status: "ready";
      readonly snapshot: Snapshot;
      /** Set when the last read failed, so the numbers are older ones. */
      readonly missedRead: MissedRead | null;
    };

type Loaded =
  | { readonly status: "refused" | MissedRead }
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
const OFFLINE_RETRY_MS = 30_000;

async function loadSnapshot(): Promise<Loaded> {
  // Asked every time: an app kept open keeps running through a flight.
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  try {
    const response = await fetch(`/api/snapshot?${new URLSearchParams({ timeZone })}`, {
      redirect: "manual",
    });
    // Cloudflare Access answers an expired sign-in with a redirect to its own page.
    if (response.type === "opaqueredirect" || response.status === 401) {
      return { status: "signed-out" };
    }
    if (response.status === 403) return { status: "refused" };
    if (!response.ok) return { status: "failed" };
    return { status: "ready", snapshot: (await response.json()) as Snapshot };
  } catch (error) {
    // `fetch` rejects with a TypeError only when no answer came; broken JSON is another error.
    return { status: error instanceof TypeError ? "offline" : "failed" };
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

/** A change made here, kept apart from the saved values until the server has it. */
type Change = {
  readonly apply: (snapshot: Snapshot) => Partial<Snapshot>;
  isSaved: boolean;
};

const withChange = (snapshot: Snapshot, { apply }: Change): Snapshot => ({
  ...snapshot,
  ...apply(snapshot),
});

type Ledger = {
  /** What the server is known to hold; null until the first load and once access is refused. */
  saved: Snapshot | null;
  missedRead: MissedRead | null;
  /** In the order they were made, whatever order their saves finish in. */
  changes: Change[];
  finishedSaves: number;
  startedLoads: number;
  shownLoad: number;
};

const shownBy = ({ saved, changes }: Ledger): Snapshot | null =>
  saved && changes.reduce(withChange, saved);

function stateOf(ledger: Ledger): Extract<Loading, { status: "ready" }> | null {
  const snapshot = shownBy(ledger);
  return snapshot && { status: "ready", snapshot, missedRead: ledger.missedRead };
}

function finishChange(ledger: Ledger, change: Change, isSaved: boolean): void {
  ledger.finishedSaves += 1;
  if (isSaved) change.isSaved = true;
  else ledger.changes = ledger.changes.filter((other) => other !== change);
  while (ledger.saved && ledger.changes[0]?.isSaved) {
    ledger.saved = withChange(ledger.saved, ledger.changes[0]);
    ledger.changes = ledger.changes.slice(1);
  }
}

/** The status says whether numbers were read, even when older ones stay on screen. */
async function loadInto(ledger: Ledger, show: (state: Loading) => void): Promise<Loaded["status"]> {
  ledger.startedLoads += 1;
  const { startedLoads: load, finishedSaves } = ledger;
  const loaded = await loadSnapshot();
  if (load < ledger.shownLoad) return "ready";
  if (loaded.status === "ready") {
    // The answer may have been read before a save that has finished since.
    if (finishedSaves !== ledger.finishedSaves) return loadInto(ledger, show);
    ledger.shownLoad = load;
    ledger.saved = loaded.snapshot;
    ledger.missedRead = null;
  } else if (loaded.status === "refused") {
    ledger.shownLoad = load;
    ledger.saved = null;
    ledger.changes = [];
  } else ledger.missedRead = loaded.status;
  const state = stateOf(ledger);
  if (state) show(state);
  else if (loaded.status !== "ready") show({ status: loaded.status });
  return loaded.status;
}

/** Until a calendar's times are read, an empty list must not pass for a free one. */
function forgetTimes(ledger: Ledger, id: string): void {
  if (!ledger.saved) return;
  const calendars = ledger.saved.calendars.map((item) => {
    const { connection } = item;
    if (item.id !== id || connection.status === "blocked") return item;
    const status = connection.status === "ok" ? "failing" : connection.status;
    return { ...item, connection: { status, lastSyncAt: null } };
  });
  ledger.saved = { ...ledger.saved, calendars };
}

/** Holds the saved values and the changes on top of them, and shows the two together. */
function useSnapshot() {
  const [state, setState] = useState<Loading>({ status: "loading" });
  const [saveFailed, setSaveFailed] = useState(false);
  const book = useRef<Ledger>({
    saved: null,
    missedRead: null,
    changes: [],
    finishedSaves: 0,
    startedLoads: 0,
    shownLoad: 0,
  });
  const show = useCallback(() => {
    const next = stateOf(book.current);
    if (next) setState(next);
  }, []);
  const reload = useCallback(() => loadInto(book.current, setState), []);

  const add = useCallback(
    (apply: Change["apply"], replaced?: Change): Change => {
      const change = { apply, isSaved: false };
      book.current.changes = [
        ...book.current.changes.filter((other) => other !== replaced),
        change,
      ];
      show();
      return change;
    },
    [show],
  );
  const finish = useCallback(
    async (change: Change, saving: Promise<boolean>): Promise<boolean> => {
      const isSaved = await saving;
      finishChange(book.current, change, isSaved);
      setSaveFailed(!isSaved);
      show();
      if (!isSaved) void reload();
      return isSaved;
    },
    [show, reload],
  );
  const markUnread = useCallback(
    (id: string) => {
      forgetTimes(book.current, id);
      show();
    },
    [show],
  );
  const settings = useCallback(() => shownBy(book.current)?.settings ?? null, []);
  return { state, saveFailed, settings, reload, add, finish, markUnread };
}

type Snapshots = ReturnType<typeof useSnapshot>;

type PendingSettings = {
  readonly settings: Settings;
  readonly change: Change;
  readonly timer: ReturnType<typeof setTimeout>;
};

/** Sends settings once they have stopped changing for a moment. */
function useSettingsSaver({ settings, add, finish }: Snapshots) {
  const pending = useRef<PendingSettings | null>(null);
  const flush = useCallback(() => {
    if (!pending.current) return;
    const { settings: latest, change, timer } = pending.current;
    clearTimeout(timer);
    pending.current = null;
    void finish(change, send("PUT", "settings", latest));
  }, [finish]);
  const saveSettings = (part: Partial<Settings>) => {
    const shown = settings();
    if (!shown) return;
    const latest = { ...shown, ...part };
    clearTimeout(pending.current?.timer);
    const change = add(() => ({ settings: latest }), pending.current?.change);
    pending.current = { settings: latest, change, timer: setTimeout(flush, SETTLE_MS) };
  };
  return { flush, saveSettings };
}

function actionsOn({ reload, add, finish, markUnread }: Snapshots): Omit<Actions, "saveSettings"> {
  const save = (apply: Change["apply"], ...request: Parameters<typeof send>) =>
    finish(add(apply), send(...request));
  const readTimesAgain = async (id: string, isOn: boolean) => {
    const status = await reload();
    if (isOn && status !== "ready") markUnread(id);
  };
  return {
    logPeriod: (date) =>
      void save(
        ({ periodStarts }) => ({ periodStarts: [...new Set([...periodStarts, date])].toSorted() }),
        "PUT",
        `cycle/periods/${date}`,
      ),
    removePeriod: (date) =>
      void save(
        ({ periodStarts }) => ({ periodStarts: periodStarts.filter((day) => day !== date) }),
        "DELETE",
        `cycle/periods/${date}`,
      ),
    saveFeelings: (date, names) =>
      void save(
        ({ feelings }) => ({
          feelings: [...feelings.filter((entry) => entry.date !== date), { date, names }],
        }),
        "PUT",
        `cycle/feelings/${date}`,
        names,
      ),
    dismissAlert: (date, rule) =>
      void save(
        ({ dismissedAlerts }) => ({
          dismissedAlerts: [
            ...dismissedAlerts.filter((alert) => alert.date !== date || alert.rule !== rule),
            { date, rule },
          ],
        }),
        "PUT",
        `alerts/${date}/${rule}`,
      ),
    restoreAlerts: (date) =>
      void save(
        ({ dismissedAlerts }) => ({
          dismissedAlerts: dismissedAlerts.filter((alert) => alert.date !== date),
        }),
        "DELETE",
        `alerts/${date}`,
      ),
    switchCalendar: (id, isOn) =>
      void save(
        ({ calendars, busyTimes }) => ({
          calendars: calendars.map((item) => (item.id === id ? { ...item, isOn } : item)),
          busyTimes: isOn ? busyTimes : busyTimes.filter(({ sourceId }) => sourceId !== id),
        }),
        "PUT",
        `calendars/${id}`,
        { isOn },
      ).then((isSaved) => {
        // The times of a calendar that was off are no longer stored, so they must be read again.
        if (isSaved) void readTimesAgain(id, isOn);
      }),
    disconnectCalendar: (id) =>
      void save(
        ({ calendars, busyTimes }) => ({
          calendars: calendars.filter((item) => item.id !== id),
          busyTimes: busyTimes.filter(({ sourceId }) => sourceId !== id),
        }),
        "DELETE",
        `calendars/${id}`,
      ),
  };
}

export function useStore(): Store {
  const snapshots = useSnapshot();
  const { state, saveFailed, reload } = snapshots;
  const { flush, saveSettings } = useSettingsSaver(snapshots);

  useEffect(() => {
    void reload();
    // iOS freezes a hidden app, so a change still waiting to be sent must leave now.
    const onVisibility = () => {
      if (document.visibilityState === "visible") void reload();
      else flush();
    };
    const onOnline = () => void reload();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [reload, flush]);

  const isOffline =
    state.status === "offline" || (state.status === "ready" && state.missedRead === "offline");
  useEffect(() => {
    if (!isOffline) return;
    // A phone on Wi-Fi without internet never fires `online`.
    const timer = setInterval(() => void reload(), OFFLINE_RETRY_MS);
    return () => clearInterval(timer);
  }, [isOffline, reload]);

  const actions: Actions = { ...actionsOn(snapshots), saveSettings };
  return { state, saveFailed, reload: () => void reload(), actions };
}
