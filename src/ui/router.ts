import { useSyncExternalStore } from "react";
import { pushEntry, scrollPageToTop } from "#app/ui/page-scroll.ts";

export const PATHS = [
  "/",
  "/giac-ngu",
  "/van-dong",
  "/xu-huong",
  "/cong-viec",
  "/cai-dat",
  "/chu-ky",
  "/canh-bao",
  "/tro-chuyen",
] as const;
export type Path = (typeof PATHS)[number];

const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

let isFollowed = false;
let followedLink: Element | null = null;
window.addEventListener("popstate", () => {
  isFollowed = false;
  followedLink = null;
});

/** False on opening the app and after Back, where the browser shows its own movement. */
export const arrivedByLink = (): boolean => isFollowed;

/** Asked of the page, not of focus: Safari does not focus a link that is tapped. */
export const isFollowedLinkGone = (): boolean => followedLink?.isConnected === false;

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

export function navigate(to: Path, search = "", link: Element | null = null): void {
  const isSameScreen = window.location.pathname === to;
  pushEntry(`${to}${search}`);
  if (!isSameScreen || search === "") scrollPageToTop();
  isFollowed = true;
  followedLink = link;
  notify();
}

/** Changes the query of the current screen without adding a step to the history. */
export function replaceSearch(search: string): void {
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}`);
  notify();
}

/** Removes the query, so a sheet it opened closes without leaving the screen. */
export function closeSearch(): void {
  window.history.replaceState(window.history.state, "", window.location.pathname);
  notify();
}

export function useSearch(): URLSearchParams {
  return new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search));
}

export function usePath(): Path {
  return toPath(useSyncExternalStore(subscribe, () => window.location.pathname));
}
