import { type JWK, SignJWT, base64url, importJWK } from "jose";
import type { PushAddress } from "#shared/push.ts";
import type { Config } from "#worker/config.ts";

const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
const RECORD_SIZE = 4096;
const LAST_RECORD = 2;
const JWT_LIFETIME = "2h";
const SEND_TIMEOUT_MS = 5000;

const bytesOf = (text: string) => new TextEncoder().encode(text);

function join(...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

type Derivation = {
  readonly secret: BufferSource;
  readonly salt: BufferSource;
  readonly info: BufferSource;
};

async function derive({ secret, salt, info }: Derivation, length: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

export type Randomness = {
  readonly salt: Uint8Array<ArrayBuffer>;
  readonly sender: CryptoKeyPair;
};

async function freshRandomness(): Promise<Randomness> {
  const sender = (await crypto.subtle.generateKey(CURVE, true, ["deriveBits"])) as CryptoKeyPair;
  return { salt: crypto.getRandomValues(new Uint8Array(16)), sender };
}

const importReceiver = (raw: BufferSource) => crypto.subtle.importKey("raw", raw, CURVE, false, []);

/** False for text of the right length that is no point on the curve. */
export async function isReceiverKey(p256dh: string): Promise<boolean> {
  try {
    await importReceiver(join(base64url.decode(p256dh)));
    return true;
  } catch {
    return false;
  }
}

/** Message encryption for Web Push, RFC 8291 with a single `aes128gcm` record. */
export async function encrypt(
  text: string,
  { p256dh, auth }: Pick<PushAddress, "p256dh" | "auth">,
  randomness?: Randomness,
): Promise<Uint8Array<ArrayBuffer>> {
  const { salt, sender } = randomness ?? (await freshRandomness());
  const receiverRaw = join(base64url.decode(p256dh));
  const receiver = await importReceiver(receiverRaw);
  const senderRaw = new Uint8Array(
    (await crypto.subtle.exportKey("raw", sender.publicKey)) as ArrayBuffer,
  );
  // Cloudflare's types call this field `$public`, but the runtime reads `public`.
  const agreement = { name: "ECDH", public: receiver } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = await crypto.subtle.deriveBits(agreement, sender.privateKey, 256);
  const secret = await derive(
    {
      secret: shared,
      salt: join(base64url.decode(auth)),
      info: join(bytesOf("WebPush: info\0"), receiverRaw, senderRaw),
    },
    32,
  );
  const [contentKey, nonce] = await Promise.all([
    derive({ secret, salt, info: bytesOf("Content-Encoding: aes128gcm\0") }, 16),
    derive({ secret, salt, info: bytesOf("Content-Encoding: nonce\0") }, 12),
  ]);
  const key = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const plain = join(bytesOf(text), new Uint8Array([LAST_RECORD]));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plain);
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);
  const header = join(salt, recordSize, new Uint8Array([senderRaw.length]), senderRaw);
  return join(header, new Uint8Array(sealed));
}

/** `PUSH_KEY` is a private P-256 key written as a JWK. */
function readKey({ PUSH_KEY }: Config): JWK {
  return JSON.parse(PUSH_KEY) as JWK;
}

export function readPublicKey(config: Config): string | null {
  if (!config.PUSH_KEY) return null;
  const { x = "", y = "" } = readKey(config);
  const point = join(new Uint8Array([4]), base64url.decode(x), base64url.decode(y));
  return base64url.encode(point);
}

export type PushMessage = {
  readonly title: string;
  readonly body: string;
  /** Full address that opens when the notification is tapped. */
  readonly navigate: string;
  /** Past this many seconds the push service drops the message. */
  readonly secondsToLive: number;
  readonly origin: string;
};

/** Sent in the declarative format, which `public/sw.js` also reads on older versions of iOS. */
export async function sendPush(
  config: Config,
  address: PushAddress,
  { title, body, navigate, secondsToLive, origin }: PushMessage,
): Promise<number> {
  const token = await new SignJWT()
    .setProtectedHeader({ typ: "JWT", alg: "ES256" })
    .setAudience(new URL(address.endpoint).origin)
    .setSubject(origin)
    .setExpirationTime(JWT_LIFETIME)
    .sign(await importJWK(readKey(config), "ES256"));
  const text = JSON.stringify({ web_push: 8030, notification: { title, body, navigate } });
  const response = await fetch(address.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${token}, k=${readPublicKey(config)}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(secondsToLive),
      Urgency: "normal",
    },
    body: await encrypt(text, address),
    redirect: "manual",
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  await response.body?.cancel();
  return response.status;
}
