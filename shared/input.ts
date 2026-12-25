import type { LocalDate } from "tinh-toan";

export const FEELINGS = ["Đau bụng", "Mệt", "Đau đầu", "Đau lưng", "Khó ngủ", "Thấy ổn"] as const;

export function isLocalDate(value: string): value is LocalDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parseFeelings(input: unknown): string[] | null {
  if (!Array.isArray(input) || new Set(input).size !== input.length) return null;
  return input.every((name) => (FEELINGS as readonly unknown[]).includes(name)) ? input : null;
}
