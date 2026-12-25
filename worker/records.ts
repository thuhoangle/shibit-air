import type { LocalDate } from "tinh-toan";
import { type AlertRule, type Settings, parseSettings } from "#shared/settings.ts";
import type { DismissedAlert, FeelingEntry } from "#shared/snapshot.ts";
import type { Config } from "#worker/config.ts";

const SAMPLE_PREFIX = "sample:";

/** What the user typed in, as opposed to what Google measured. */
export type Records = {
  readonly settings: Settings | null;
  readonly periodStarts: readonly LocalDate[];
  readonly feelings: readonly FeelingEntry[];
  readonly dismissedAlerts: readonly DismissedAlert[];
};

/** Entries made while looking at the sample are kept apart from real ones. */
export function recordOwner(config: Config, userId: string): string {
  if (config.DATA_SOURCE === "real") return userId;
  if (config.DATA_SOURCE === "sample") return `${SAMPLE_PREFIX}${userId}`;
  throw new Error("DATA_SOURCE must be real or sample");
}

export async function saveSettings(
  db: D1Database,
  owner: string,
  settings: Settings,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO settings (user_id, data) VALUES (?, ?)
       ON CONFLICT (user_id) DO UPDATE SET data = excluded.data`,
    )
    .bind(owner, JSON.stringify(settings))
    .run();
}

export async function addPeriodStart(
  db: D1Database,
  owner: string,
  date: LocalDate,
): Promise<void> {
  await db
    .prepare("INSERT INTO period_starts (user_id, date) VALUES (?, ?) ON CONFLICT DO NOTHING")
    .bind(owner, date)
    .run();
}

export async function removePeriodStart(
  db: D1Database,
  owner: string,
  date: LocalDate,
): Promise<void> {
  await db
    .prepare("DELETE FROM period_starts WHERE user_id = ? AND date = ?")
    .bind(owner, date)
    .run();
}

export async function saveFeelings(
  db: D1Database,
  owner: string,
  { date, names }: FeelingEntry,
): Promise<void> {
  // For the sample an empty row has to stay, or the invented feelings of that day would return.
  if (names.length === 0 && !owner.startsWith(SAMPLE_PREFIX)) {
    await db.prepare("DELETE FROM feelings WHERE user_id = ? AND date = ?").bind(owner, date).run();
    return;
  }
  await db
    .prepare(
      `INSERT INTO feelings (user_id, date, names) VALUES (?, ?, ?)
       ON CONFLICT (user_id, date) DO UPDATE SET names = excluded.names`,
    )
    .bind(owner, date, JSON.stringify(names))
    .run();
}

export async function dismissAlert(
  db: D1Database,
  owner: string,
  { date, rule }: DismissedAlert,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO dismissed_alerts (user_id, date, rule) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
    )
    .bind(owner, date, rule)
    .run();
}

export async function restoreAlerts(db: D1Database, owner: string, date: LocalDate): Promise<void> {
  await db
    .prepare("DELETE FROM dismissed_alerts WHERE user_id = ? AND date = ?")
    .bind(owner, date)
    .run();
}

type RecordRow = Readonly<Record<"data" | "date" | "names" | "rule", string>>;

export async function readRecords(db: D1Database, owner: string): Promise<Records> {
  const rowsOf = async (sql: string) =>
    (await db.prepare(sql).bind(owner).all<RecordRow>()).results;
  const [settings, periods, feelings, alerts] = await Promise.all([
    rowsOf("SELECT data FROM settings WHERE user_id = ?"),
    rowsOf("SELECT date FROM period_starts WHERE user_id = ? ORDER BY date"),
    rowsOf("SELECT date, names FROM feelings WHERE user_id = ? ORDER BY date"),
    rowsOf("SELECT date, rule FROM dismissed_alerts WHERE user_id = ? ORDER BY date, rule"),
  ]);
  const [stored] = settings;
  return {
    settings: stored ? parseSettings(JSON.parse(stored.data)) : null,
    periodStarts: periods.map(({ date }) => date),
    feelings: feelings.map(({ date, names }) => ({ date, names: JSON.parse(names) as string[] })),
    dismissedAlerts: alerts.map(({ date, rule }) => ({ date, rule: rule as AlertRule })),
  };
}
