export interface CivilDate {
  year: number;
  month: number;
  day: number;
}

const DAY_MS = 86_400_000;

const pad = (n: number, width: number) => String(n).padStart(width, "0");

export function isoDate(date: CivilDate): string {
  return `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

export function toCivilDate(iso: string): CivilDate {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) throw new Error(`Ngày không hợp lệ: ${iso}`);
  return { year, month, day };
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Converts a UTC timestamp to local wall-clock ISO text using an API offset such as "25200s". */
export function toLocalIso(timestamp: string, utcOffset = "0s"): string {
  const offsetMs = Number.parseFloat(utcOffset) * 1000;
  return new Date(Date.parse(timestamp) + offsetMs).toISOString().slice(0, 16);
}

export function utcDate(timestamp: string): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}
