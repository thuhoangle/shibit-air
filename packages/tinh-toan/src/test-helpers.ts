import { addDays, MINUTE_MS } from "./time.ts";
import type { LocalDate, Stamp } from "./time.ts";
import type { DailyValue, SleepSession, Workout } from "./types.ts";

/** Builds a stamp from local wall-clock time, in Vietnam (+7) unless told otherwise. */
export function local(text: string, offsetHours = 7): Stamp {
  const offsetMinutes = offsetHours * 60;
  return { at: Date.parse(`${text}:00Z`) - offsetMinutes * MINUTE_MS, offsetMinutes };
}

export function session(
  start: Stamp,
  end: Stamp,
  overrides: Partial<SleepSession> = {},
): SleepSession {
  const minutesAsleep = (end.at - start.at) / MINUTE_MS;
  return { id: `${start.at}`, start, end, minutesAsleep, processed: true, ...overrides };
}

export function workout(start: Stamp, end: Stamp, type = "RUNNING"): Workout {
  return { id: `${start.at}`, type, start, end };
}

/** Repeats `pattern` over the `days` dates that end the day before `date`. */
export function valuesBefore(
  date: LocalDate,
  days: number,
  pattern: readonly number[],
): DailyValue[] {
  return Array.from({ length: days }, (_, index) => ({
    date: addDays(date, index - days),
    value: pattern[index % pattern.length] ?? 0,
  }));
}
