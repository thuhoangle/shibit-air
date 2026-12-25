import { type Request, collect } from "google-health/api.ts";

export function readPoints<T>(
  request: Request,
  type: string,
  method: "list" | "reconcile",
  filter: string,
) {
  const suffix = method === "reconcile" ? ":reconcile" : "";
  return collect<T>("dataPoints", (pageToken) => {
    const query = new URLSearchParams({ filter, ...(pageToken ? { pageToken } : {}) });
    return request(`dataTypes/${type}/dataPoints${suffix}?${query}`);
  });
}

export function between(field: string, start: string, end: string): string {
  return `${field} >= "${start}" AND ${field} < "${end}"`;
}

export function readDaily(request: Request, type: string, start: string, end: string) {
  const field = `${type.replaceAll("-", "_")}.date`;
  return readPoints<unknown>(request, type, "list", between(field, start, end));
}

export function readRollup<T>(request: Request, path: string, body: object) {
  return collect<T>("rollupDataPoints", (pageToken) =>
    request(`dataTypes/${path}`, { ...body, ...(pageToken ? { pageToken } : {}) }),
  );
}
