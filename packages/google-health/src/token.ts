const TOKEN_URL = "https://oauth2.googleapis.com/token";

export interface Credentials {
  clientId: string;
  clientSecret: string;
}

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
  id_token?: string;
}

export class TokenError extends Error {
  readonly code: string;

  constructor(code: string, description: string) {
    super(`Google từ chối cấp token: ${code}. ${description}`);
    this.name = "TokenError";
    this.code = code;
  }
}

export async function requestToken(
  credentials: Credentials,
  params: Record<string, string>,
): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      ...params,
    }),
  });
  const body = (await response.json()) as TokenResponse & {
    error?: string;
    error_description?: string;
  };
  if (!response.ok) {
    throw new TokenError(body.error ?? `HTTP ${response.status}`, body.error_description ?? "");
  }
  return body;
}
