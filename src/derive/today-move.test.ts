import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { readMoveCard } from "#app/derive/today-move.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const health = (change: Partial<Snapshot> = {}) => readHealth({ ...sample, ...change }, 0);

test("skips days without a record instead of counting them as zero", () => {
  expect(readMoveCard(health())).toMatchObject({ total: 143, note: "Còn 7 phút là đủ 150" });
  const activeMinutes = sample.activeMinutes?.slice(2) ?? [];
  expect(readMoveCard(health({ activeMinutes }))).toMatchObject({
    note: "Có 2 ngày chưa có số",
    dots: { length: 5 },
  });
  expect(readMoveCard(health({ activeMinutes: null }))).toBeNull();
});
