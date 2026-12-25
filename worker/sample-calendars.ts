import type { Snapshot } from "#shared/snapshot.ts";

type State = "on" | "off" | "removed";
export type SampleSwitches = ReadonlyMap<string, State>;

export async function saveSampleSwitch(
  db: D1Database,
  userId: string,
  id: string,
  state: State,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO sample_calendars (user_id, id, state) VALUES (?, ?, ?)
       ON CONFLICT (user_id, id) DO UPDATE SET state = excluded.state`,
    )
    .bind(userId, id, state)
    .run();
}

export async function readSampleSwitches(db: D1Database, userId: string): Promise<SampleSwitches> {
  const { results } = await db
    .prepare("SELECT id, state FROM sample_calendars WHERE user_id = ?")
    .bind(userId)
    .all<{ id: string; state: State }>();
  return new Map(results.map(({ id, state }) => [id, state]));
}

export function applySwitches(
  { calendars, busyTimes }: Snapshot,
  switches: SampleSwitches,
): Pick<Snapshot, "calendars" | "busyTimes"> {
  const isOn = (id: string) => (switches.get(id) ?? "on") === "on";
  return {
    calendars: calendars
      .filter(({ id }) => switches.get(id) !== "removed")
      .map((calendar) => ({ ...calendar, isOn: isOn(calendar.id) })),
    busyTimes: busyTimes.filter(({ sourceId }) => isOn(sourceId)),
  };
}
