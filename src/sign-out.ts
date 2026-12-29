import { useEffect } from "react";
import { forgetAllChats } from "#app/chat.ts";
import { stopPhoneNotices } from "#app/push.ts";

const CHANNEL = "sign-out";

/** A new page load is what clears the numbers from memory. */
const leave = (): void => window.location.replace("/");

/** Ends the session here and in every other open tab. False when the person is still signed in. */
export async function signOut(): Promise<boolean> {
  try {
    // First, because the server takes this only from someone who is signed in.
    await stopPhoneNotices();
    const { ok, status } = await fetch("/api/session", { method: "DELETE" });
    if (!ok && status !== 401) return false;
  } catch {
    return false;
  }
  forgetAllChats();
  const channel = new BroadcastChannel(CHANNEL);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a channel takes no origin
  channel.postMessage(null);
  channel.close();
  leave();
  return true;
}

/** Clears the numbers when another tab signs out, or when Back brings a kept page to life. */
export function useSignedOutElsewhere(): void {
  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL);
    channel.addEventListener("message", leave);
    const onPageShow = ({ persisted }: PageTransitionEvent) => {
      if (persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      channel.close();
    };
  }, []);
}
