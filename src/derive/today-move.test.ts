import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { readMoveCard } from "#app/derive/today-move.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const sample = createSample();
const health = (change: Partial<Snapshot> = {}) => readHealth({ ...sample, ...change }, 0);

test("skips days without a record instead of counting them as zero", () => {
  expect(readMoveCard(health())).toMatchObject({ total: 143, note: "Còn 7 phút là đủ 150" });
  const activeMinutes = sample.activeMinutes?.filter((_, index) => index !== 2 && index !== 4);
  const card = readMoveCard(health({ activeMinutes: activeMinutes ?? [] }));
  expect(card).toMatchObject({ title: "Vận động 7 ngày", note: "Có 2 ngày chưa có số" });
  expect(card?.dots).toHaveLength(5);
  expect(readMoveCard(health({ activeMinutes: null }))).toBeNull();
});

test("says which days the total covers", () => {
  const all = sample.activeMinutes ?? [];
  expect(readMoveCard(health({ activeMinutes: all.slice(-3) }))).toMatchObject({
    title: "Vận động, 3 ngày đầu",
    note: "Mỗi tuần nên đủ 150",
  });
  expect(readMoveCard(health({ activeMinutes: all.slice(0, -1) }))).toMatchObject({
    title: "Vận động, tới hôm qua",
    note: "Hôm nay chưa có số",
  });
});
