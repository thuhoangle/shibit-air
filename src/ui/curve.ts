export type Point = readonly [x: number, y: number];

const at = (value: number) => value.toFixed(1);

/** A smooth left-to-right path that never overshoots the values it passes through. */
export function smoothPath(points: readonly Point[]): string {
  let path = "";
  let previous: Point | undefined;
  for (const [x, y] of points) {
    if (previous) {
      const middle = at((previous[0] + x) / 2);
      path += `C${middle} ${at(previous[1])} ${middle} ${at(y)} ${at(x)} ${at(y)}`;
    } else {
      path = `M${at(x)} ${at(y)}`;
    }
    previous = [x, y];
  }
  return path;
}

/** Position on the 342×206 half circle used by Công việc and Cài đặt; `share` runs 0 to 1. */
export function arcPoint(share: number): Point {
  const angle = Math.PI * (1 - share);
  return [171 + 146 * Math.cos(angle), 176 - 146 * Math.sin(angle)];
}

export function arcPath(from: number, to: number): string {
  const [startX, startY] = arcPoint(from);
  const [endX, endY] = arcPoint(to);
  return `M${at(startX)} ${at(startY)}A146 146 0 0 1 ${at(endX)} ${at(endY)}`;
}

/** Height of `smoothPath` at `x`, for a mark that has to sit on the line. */
export function smoothPathHeight(points: readonly Point[], x: number): number {
  const index = Math.max(
    points.findIndex(([end]) => x <= end),
    1,
  );
  const [startX, startY] = points[index - 1] ?? [0, 0];
  const [endX, endY] = points[index] ?? [startX, startY];
  const share = (x - startX) / (endX - startX || 1);
  let low = 0;
  let high = 1;
  for (let step = 0; step < 20; step += 1) {
    const t = (low + high) / 2;
    const reached = 1.5 * t * (1 - t) + t ** 3;
    if (reached < share) low = t;
    else high = t;
  }
  return startY + (endY - startY) * low ** 2 * (3 - 2 * low);
}
