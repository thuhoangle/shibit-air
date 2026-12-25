import { useSyncExternalStore } from "react";

export const PATHS = [
  "/",
  "/giac-ngu",
  "/van-dong",
  "/xu-huong",
  "/cong-viec",
  "/cai-dat",
  "/chu-ky",
  "/canh-bao",
] as const;
export type Path = (typeof PATHS)[number];

const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

let isFollowed = false;
window.addEventListener("popstate", () => {
  isFollowed = false;
});

/** False on opening the app and after Back, where the browser shows its own movement. */
export const arrivedByLink = (): boolean => isFollowed;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export function toPath(pathname: string): Path {
  return PATHS.find((path) => path === pathname) ?? "/";
}

export function navigate(to: Path, search = ""): void {
  const isSameScreen = window.location.pathname === to;
  window.history.pushState(null, "", `${to}${search}`);
  if (!isSameScreen || search === "") window.scrollTo(0, 0);
  isFollowed = true;
  notify();
}

/** Changes the query of the current screen without adding a step to the history. */
export function replaceSearch(search: string): void {
  window.history.replaceState(null, "", `${window.location.pathname}${search}`);
  notify();
}

/** Removes the query, so a sheet it opened closes without leaving the screen. */
export function closeSearch(): void {
  window.history.replaceState(null, "", window.location.pathname);
  notify();
}

export function useSearch(): URLSearchParams {
  return new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search));
}

export function usePath(): Path {
  return toPath(useSyncExternalStore(subscribe, () => window.location.pathname));
}
