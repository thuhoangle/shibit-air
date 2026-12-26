function base64Url(bytes: Uint8Array): string {
  const text = btoa(String.fromCodePoint(...bytes));
  return text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export const randomText = (): string => base64Url(crypto.getRandomValues(new Uint8Array(32)));

/** Both `randomText` and `sha256` give 43 characters. */
export const isRandomText = (text: string): boolean => /^[\w-]{43}$/.test(text);

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return base64Url(new Uint8Array(digest));
}
