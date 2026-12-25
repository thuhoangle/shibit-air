import type { Snapshot } from "#shared/snapshot.ts";
import type { Records } from "#worker/records.ts";

export function overlaySample(sample: Snapshot, records: Records): Snapshot {
  const feelings = new Map(
    [...sample.feelings, ...records.feelings].map((entry) => [entry.date, entry]),
  );
  return {
    ...sample,
    settings: records.settings ?? sample.settings,
    periodStarts: [...new Set([...sample.periodStarts, ...records.periodStarts])].toSorted(),
    feelings: [...feelings.values()]
      .filter(({ names }) => names.length > 0)
      .toSorted((a, b) => a.date.localeCompare(b.date)),
    dismissedAlerts: [...sample.dismissedAlerts, ...records.dismissedAlerts],
  };
}
