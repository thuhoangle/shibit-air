import type { LocalDate, Stamp } from "tinh-toan";
import { localMinuteOfDay } from "tinh-toan";

const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const SHORT_WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export function weekdayIndex(date: LocalDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function weekdayName(date: LocalDate): string {
  return WEEKDAYS[weekdayIndex(date)] ?? "";
}

export function shortWeekday(date: LocalDate): string {
  return SHORT_WEEKDAYS[weekdayIndex(date)] ?? "";
}

/** `25/12` */
export function shortDate(date: LocalDate): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day}/${month}`;
}

/** `6g 15p`, `2g`, `45p` */
export function compactDuration(minutes: number): string {
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}p`;
  return rest === 0 ? `${hours}g` : `${hours}g ${rest}p`;
}

/** `15 phút`, `1 giờ`, `1g 18p` */
export function spokenDuration(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return `${total} phút`;
  return total % 60 === 0 ? `${total / 60} giờ` : compactDuration(total);
}

export function clockOf(minuteOfDay: number): string {
  const minute = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  return `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;
}

export function clockTime(stamp: Stamp): string {
  return clockOf(localMinuteOfDay(stamp));
}

/** `4.212` */
export function wholeNumber(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, ".");
}

/** `5,2` */
export function oneDecimal(value: number): string {
  return value.toFixed(1).replace(".", ",").replace(/,0$/, "");
}
