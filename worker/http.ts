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
