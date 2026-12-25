const TOP = 18.6;
const BOTTOM = 110.4;
/** A flatter curve is drawn flatter, instead of stretching tiny changes to full height. */
const SMALLEST_SPAN = 0.3;

/** Heights of skin temperatures in a drawing 176 tall. */
export function curveHeights(temperatures: readonly number[]): number[] {
  const low = Math.min(...temperatures);
  const high = Math.max(...temperatures);
  const span = Math.max(high - low, SMALLEST_SPAN);
  const scale = (BOTTOM - TOP) / span;
  return temperatures.map((value) => (TOP + BOTTOM) / 2 - (value - (low + high) / 2) * scale);
}
