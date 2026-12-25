import type { SleepSession } from "tinh-toan";

const nightOf = ({ id }: SleepSession): string => id.replace(/^(mau-\d{4}-\d{2}-\d{2})-\d+$/, "$1");

/** The sample records last night in two parts. Tests that change whole nights use one record each. */
export function wholeNights(sleep: readonly SleepSession[]): SleepSession[] {
  const nights = new Map<string, SleepSession>();
  for (const part of sleep) {
    const id = nightOf(part);
    const first = nights.get(id);
    const minutesAsleep = (first?.minutesAsleep ?? 0) + (part.minutesAsleep ?? 0);
    nights.set(id, { ...part, id, start: first?.start ?? part.start, minutesAsleep });
  }
  return [...nights.values()];
}
