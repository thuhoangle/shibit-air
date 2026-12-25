import { useEffect, useState } from "react";

const MINUTE_MS = 60_000;

/** Current time, refreshed every minute and when the app comes back to the front. */
export function useClock(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, MINUTE_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return now;
}
