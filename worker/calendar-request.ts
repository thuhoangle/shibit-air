export class CalendarError extends Error {
  constructor(kind: string) {
    super(kind);
    this.name = `CalendarError ${kind}`;
  }
}

const TIMEOUT_MS = 4000;

export async function withDeadline<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const expired = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    const error = new CalendarError("timeout");
    controller.abort(error);
    expired.reject(error);
  }, TIMEOUT_MS);
  try {
    return await Promise.race([run(controller.signal), expired.promise]);
  } finally {
    clearTimeout(timer);
  }
}
