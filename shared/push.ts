export const NOTICE_KINDS = ["bedtime", "body"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export type NoticeSwitches = Readonly<Record<NoticeKind, boolean>>;

/** What a browser hands out when it agrees to receive notifications. */
export type PushAddress = {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
};

export type PushDevice = PushAddress & {
  readonly timeZone: string;
  readonly switches: NoticeSwitches;
};

export type PushState = {
  /** Null while the server cannot send anything. */
  readonly publicKey: string | null;
  readonly devices: readonly Pick<PushDevice, "endpoint" | "switches">[];
};

const isText = (value: unknown): value is string => typeof value === "string";

/** Only Apple's push service is allowed, so the server never posts to an address of choice. */
function isAppleEndpoint(value: unknown): value is string {
  if (!isText(value) || value.length > 1024 || !URL.canParse(value)) return false;
  const { protocol, hostname, port, username } = new URL(value);
  return (
    protocol === "https:" && hostname.endsWith(".push.apple.com") && port === "" && username === ""
  );
}

function isSwitches(value: unknown): value is NoticeSwitches {
  if (typeof value !== "object" || value === null) return false;
  const fields = new Map(Object.entries(value));
  return NOTICE_KINDS.every((kind) => typeof fields.get(kind) === "boolean");
}

/** Base64url of 65 and 16 bytes, the sizes Web Push fixes for the two keys. */
const PUBLIC_KEY = /^[\w-]{87}$/;
const AUTH_SECRET = /^[\w-]{22}$/;

const CHECKS: { readonly [Key in keyof PushDevice]: (value: unknown) => boolean } = {
  endpoint: isAppleEndpoint,
  p256dh: (value) => isText(value) && PUBLIC_KEY.test(value),
  auth: (value) => isText(value) && AUTH_SECRET.test(value),
  timeZone: isText,
  switches: isSwitches,
};

function hasValid(input: unknown, keys: readonly (keyof PushDevice)[]): boolean {
  if (typeof input !== "object" || input === null) return false;
  const fields = new Map(Object.entries(input));
  return keys.every((key) => CHECKS[key](fields.get(key)));
}

export const parsePushDevice = (input: unknown): PushDevice | null =>
  hasValid(input, ["endpoint", "p256dh", "auth", "timeZone", "switches"])
    ? (input as PushDevice)
    : null;

export type PhonePlace = Pick<PushDevice, "endpoint" | "timeZone">;

export const parsePhonePlace = (input: unknown): PhonePlace | null =>
  hasValid(input, ["endpoint", "timeZone"]) ? (input as PhonePlace) : null;
