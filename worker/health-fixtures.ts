import type { SQLInputValue } from "node:sqlite";

const MINUTE_MS = 60_000;
const VIETNAM_MINUTES = 420;

type Stage = readonly [type: string, fromMinute: number, toMinute: number];
type SessionOptions = {
  readonly minutesAsleep?: number | null;
  readonly processed?: boolean;
  readonly stages?: readonly Stage[];
};

const utc = (at: number): string => new Date(at).toISOString().replace(".000Z", "Z");
const local = (text: string): number => Date.parse(`${text}:00+07:00`);

export const stamp = (text: string) => ({ at: local(text), offsetMinutes: VIETNAM_MINUTES });

/** An invented Google sleep record. A `minutesAsleep` of null leaves the field out. */
export function sleepPoint(start: string, end: string, options: SessionOptions = {}) {
  const { minutesAsleep = 100, processed = true, stages = [] } = options;
  const from = local(start);
  return {
    name: `sleep-${start}`,
    sleep: {
      interval: {
        startTime: utc(from),
        endTime: utc(local(end)),
        startUtcOffset: "25200s",
        endUtcOffset: "25200s",
      },
      metadata: { processed },
      stages: stages.map(([type, first, last]) => ({
        type,
        startTime: utc(from + first * MINUTE_MS),
        endTime: utc(from + last * MINUTE_MS),
      })),
      summary: {
        stagesSummary: [{ type: "LIGHT", minutes: "100" }],
        ...(minutesAsleep === null ? {} : { minutesAsleep: String(minutesAsleep) }),
      },
    },
  };
}

type StoredDay = {
  readonly summary?: Readonly<Record<string, number>>;
  readonly sleepPoints?: readonly ReturnType<typeof sleepPoint>[];
  readonly heartRate?: readonly { readonly start: string; readonly bpm: (number | null)[] }[];
};
type Sqlite = { prepare(sql: string): { run(...values: SQLInputValue[]): unknown } };

export function storeDay(
  sqlite: Sqlite,
  userId: string,
  date: string,
  { summary = {}, ...detail }: StoredDay,
): void {
  sqlite
    .prepare("INSERT INTO days (user_id, date, data, updated_at) VALUES (?, ?, ?, ?)")
    .run(userId, date, JSON.stringify({ summary, detail }), "2026-12-26T00:00:00Z");
}
