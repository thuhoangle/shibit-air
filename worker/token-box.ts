import type { Config } from "#worker/config.ts";

const IV_BYTES = 12;
const KEY_BYTES = 32;

/** `purpose` is `health` or the id of a calendar. */
export type TokenOwner = { readonly userId: string; readonly purpose: string };

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (character) => character.codePointAt(0) ?? 0);
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCodePoint(...bytes));
}

function keyBytes(config: Config): Uint8Array<ArrayBuffer> | null {
  try {
    const bytes = fromBase64(config.TOKEN_KEY ?? "");
    return bytes.length === KEY_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

export function hasTokenKey(config: Config): boolean {
  return keyBytes(config) !== null;
}

function importKey(config: Config): Promise<CryptoKey> {
  const bytes = keyBytes(config);
  if (!bytes) throw new Error("TOKEN_KEY must be 32 bytes in base64");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Ties the ciphertext to its row, so a token copied to another user or calendar will not open. */
function algorithm(iv: Uint8Array<ArrayBuffer>, { userId, purpose }: TokenOwner) {
  const additionalData = new TextEncoder().encode(JSON.stringify([userId, purpose]));
  return { name: "AES-GCM", iv, additionalData };
}

export async function sealToken(
  config: Config,
  owner: TokenOwner,
  refreshToken: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const text = new TextEncoder().encode(refreshToken);
  const sealed = await crypto.subtle.encrypt(algorithm(iv, owner), await importKey(config), text);
  return toBase64(new Uint8Array([...iv, ...new Uint8Array(sealed)]));
}

export async function openToken(
  config: Config,
  owner: TokenOwner,
  sealed: string,
): Promise<string> {
  const bytes = fromBase64(sealed);
  const parameters = algorithm(bytes.slice(0, IV_BYTES), owner);
  const key = await importKey(config);
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(parameters, key, bytes.slice(IV_BYTES)),
  );
}
