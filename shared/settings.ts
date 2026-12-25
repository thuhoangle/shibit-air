export const BLOCKS = ["work", "diff", "vitals", "move", "cycle"] as const;
export type Block = (typeof BLOCKS)[number];

export const ALERT_RULES = ["several-measures", "sleep-owed", "low-hrv", "bedtime"] as const;
export type AlertRule = (typeof ALERT_RULES)[number];

export type Settings = {
  readonly targetMinutes: number;
  readonly preparationMinutes: number;
  /** Minutes after local midnight, used on days without an early event. */
  readonly normalWakeMinute: number;
  readonly cycleInMessage: boolean;
  readonly blockOrder: readonly Block[];
  readonly hiddenBlocks: readonly Block[];
  readonly alerts: Readonly<Record<AlertRule, boolean>>;
};

export const DEFAULT_SETTINGS: Settings = {
  targetMinutes: 435,
  preparationMinutes: 30,
  normalWakeMinute: 600,
  cycleInMessage: true,
  blockOrder: BLOCKS,
  hiddenBlocks: [],
  alerts: { "several-measures": true, "sleep-owed": true, "low-hrv": false, bedtime: true },
};

export const LIMITS = {
  targetMinutes: { min: 360, max: 600, step: 15 },
  preparationMinutes: { min: 0, max: 120, step: 5 },
  normalWakeMinute: { min: 300, max: 720, step: 15 },
} as const;

type LimitedKey = keyof typeof LIMITS;

export function clampSetting(key: LimitedKey, value: number): number {
  const { min, max, step } = LIMITS[key];
  return Math.max(min, Math.min(max, Math.round(value / step) * step));
}

function isWithin(key: LimitedKey, value: unknown): value is number {
  const { min, max } = LIMITS[key];
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max;
}

function isBlockList(value: unknown): value is Block[] {
  return (
    Array.isArray(value) &&
    new Set(value).size === value.length &&
    value.every((item) => BLOCKS.includes(item))
  );
}

function isAlertSwitches(value: unknown): value is Settings["alerts"] {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.keys(value).length === ALERT_RULES.length &&
    ALERT_RULES.every((rule) => typeof (value as Record<string, unknown>)[rule] === "boolean")
  );
}

const CHECKS: { readonly [Key in keyof Settings]: (value: unknown) => boolean } = {
  targetMinutes: (value) => isWithin("targetMinutes", value),
  preparationMinutes: (value) => isWithin("preparationMinutes", value),
  normalWakeMinute: (value) => isWithin("normalWakeMinute", value),
  cycleInMessage: (value) => typeof value === "boolean",
  blockOrder: (value) => isBlockList(value) && value.length === BLOCKS.length,
  hiddenBlocks: isBlockList,
  alerts: isAlertSwitches,
};

/** Returns null when any field is missing, unknown or out of range, so a bad write changes nothing. */
export function parseSettings(input: unknown): Settings | null {
  if (typeof input !== "object" || input === null) return null;
  const fields = new Map(Object.entries(input));
  const checks = Object.entries(CHECKS);
  const isValid =
    fields.size === checks.length && checks.every(([key, check]) => check(fields.get(key)));
  return isValid ? (input as Settings) : null;
}
