export const MINUTE_MS = 60_000;
export const DAY_MINUTES = 1440;
const DAY_MS = DAY_MINUTES * MINUTE_MS;

/** A moment plus the UTC offset that applied where the user was at that moment. */
export type Stamp = { readonly at: number; readonly offsetMinutes: number };

/** Local calendar date, `YYYY-MM-DD`. */
export type LocalDate = string;

export type ClockWindow = { readonly startMinute: number; readonly endMinute: number };

export function localDate(stamp: Stamp): LocalDate {
  return new Date(stamp.at + stamp.offsetMinutes * MINUTE_MS).toISOString().slice(0, 10);
}

export function localMinuteOfDay(stamp: Stamp): number {
  const localMinutes = Math.floor(stamp.at / MINUTE_MS) + stamp.offsetMinutes;
  return ((localMinutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function minutesBetween(from: Stamp, to: Stamp): number {
  return (to.at - from.at) / MINUTE_MS;
}

/** The end is exclusive, and the window may cross midnight. */
export function isInWindow(minuteOfDay: number, window: ClockWindow): boolean {
  const { startMinute, endMinute } = window;
  return startMinute <= endMinute
    ? minuteOfDay >= startMinute && minuteOfDay < endMinute
    : minuteOfDay >= startMinute || minuteOfDay < endMinute;
}

export function requireAtLeast(name: string, value: number, minimum: number): void {
  if (!Number.isFinite(value) || value < minimum) {
    throw new RangeError(`${name} must be a number of at least ${minimum}, got ${value}`);
  }
}
