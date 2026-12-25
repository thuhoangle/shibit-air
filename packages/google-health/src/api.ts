const BASE_URL = "https://health.googleapis.com/v4/users/me";
const RETRYABLE = new Set([429, 503, 504]);
const MAX_ATTEMPTS = 4;
/** Shared by all reads of one sync, because a free Worker may send 50 requests per run. */
const MAX_RETRIES = 8;

export interface Page {
  body: Record<string, unknown>;
  bytes: number;
}

export type Request = (path: string, body?: unknown) => Promise<Page>;

export type Fetched<T> =
  | { status: "ok"; items: T[]; bytes: number; pages: number }
  | { status: "empty"; items: []; bytes: number; pages: number }
  | { status: "error"; items: []; bytes: 0; pages: 0; code: string; message: string };

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

function toApiError(httpStatus: number, text: string): ApiError {
  try {
    const { error } = JSON.parse(text) as {
      error: { status?: string; message?: string; details?: { reason?: string }[] };
    };
    const reason = error.details?.find((detail) => detail.reason)?.reason;
    const code = [`HTTP ${httpStatus}`, error.status, reason].filter(Boolean).join(" ");
    return new ApiError(code, error.message ?? "");
  } catch {
    return new ApiError(`HTTP ${httpStatus}`, "Google trả về nội dung không phải JSON.");
  }
}

export function createRequest(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Request {
  let retriesLeft = MAX_RETRIES;
  const canRetry = (status: number, attempt: number): boolean =>
    RETRYABLE.has(status) && attempt < MAX_ATTEMPTS && retriesLeft > 0;
  return async (path, body) => {
    for (let attempt = 1; ; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each attempt depends on the one before
      const response = await fetchImpl(`${BASE_URL}/${path}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      // oxlint-disable-next-line no-await-in-loop -- belongs to the attempt above
      const text = await response.text();
      if (response.ok) {
        return { body: JSON.parse(text || "{}"), bytes: new TextEncoder().encode(text).byteLength };
      }
      if (!canRetry(response.status, attempt)) throw toApiError(response.status, text);
      retriesLeft -= 1;
      // oxlint-disable-next-line no-await-in-loop -- the pause comes before the next attempt
      await sleep(2 ** attempt * 250 * (1 + Math.random()));
    }
  };
}

/** Follows nextPageToken to the end and keeps "no data" distinct from "Google refused". */
export async function collect<T>(
  field: string,
  loadPage: (pageToken?: string) => Promise<Page>,
): Promise<Fetched<T>> {
  const items: T[] = [];
  let bytes = 0;
  let pages = 0;
  let pageToken: string | undefined;
  try {
    do {
      // oxlint-disable-next-line no-await-in-loop -- each page names the next one
      const page = await loadPage(pageToken);
      items.push(...((page.body[field] as T[] | undefined) ?? []));
      bytes += page.bytes;
      pages += 1;
      pageToken = (page.body["nextPageToken"] as string | undefined) || undefined;
    } while (pageToken);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return {
      status: "error",
      items: [],
      bytes: 0,
      pages: 0,
      code: error.code,
      message: error.message,
    };
  }
  if (items.length === 0) return { status: "empty", items: [], bytes, pages };
  return { status: "ok", items, bytes, pages };
}
