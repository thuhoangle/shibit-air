import { DAY_MINUTES, MINUTE_MS } from "./time.ts";
import type { LocalDate, Stamp } from "./time.ts";

// Loading time zone data costs over 10 ms once. At module load that falls outside a Worker's
// 10 ms request limit.
new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric" }).formatToParts(0);

/** Converts between instants and wall-clock time in one IANA time zone. */
export type Zone = {
  readonly stampAt: (at: number) => Stamp;
  readonly instantOf: (date: LocalDate, minuteOfDay: number) => number;
};

/** @throws RangeError when the time zone name is unknown. */
export function createZone(timeZone: string): Zone {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });

  const offsetMinutesAt = (at: number): number => {
    const parts: Record<string, number> = {};
    for (const { type, value } of format.formatToParts(at)) {
      parts[type] = Number(value);
    }
    const { year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0 } = parts;
    const local = Date.UTC(year, month - 1, day, hour, minute, second);
    return Math.round((local - Math.floor(at / 1000) * 1000) / MINUTE_MS);
  };

  const instantOf = (date: LocalDate, minuteOfDay: number): number => {
    const local = Date.parse(`${date}T00:00:00Z`) + minuteOfDay * MINUTE_MS;
    const dayMs = DAY_MINUTES * MINUTE_MS;
    const before = local - offsetMinutesAt(local - dayMs) * MINUTE_MS;
    const after = local - offsetMinutesAt(local + dayMs) * MINUTE_MS;
    const matches = [before, after].filter((at) => at + offsetMinutesAt(at) * MINUTE_MS === local);
    // A clock time skipped by a spring change has no match: use the old offset, which lands after it.
    return matches.length > 0 ? Math.min(...matches) : before;
  };

  return { stampAt: (at) => ({ at, offsetMinutes: offsetMinutesAt(at) }), instantOf };
}
