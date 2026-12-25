export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export function errorResponse(status: number, code: string): Response {
  return Response.json({ error: code }, { status });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

/** `Response.redirect` returns immutable headers, which would block adding `Cache-Control`. */
export function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location } });
}
