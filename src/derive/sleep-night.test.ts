import type { SleepSession } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { expect, test } from "vitest";
import { type Health, readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { type NightView, describePick, readSleepNight } from "#app/derive/sleep-night.ts";
import { createSample } from "#shared/sample.ts";
import type { NightDetail, SleepStage, Snapshot, StageName } from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const withChange = (change: Partial<Snapshot>) => readHealth({ ...sample, ...change }, 0);
const isLastNight = ({ id }: SleepSession): boolean => id.startsWith(`mau-${TODAY}`);
const pastNights = sample.sleep.filter((night) => !isLastNight(night));
const at = (clock: string, date = TODAY) => ({
  at: Date.parse(`${date}T${clock}:00+07:00`),
  offsetMinutes: 420,
});

function view(health: Health): NightView {
  const night = readSleepNight(health);
  if (!("joined" in night)) throw new Error(`expected a night, got ${night.status}`);
  return night;
}

const detailsWith = (change: Partial<NightDetail>) =>
  sample.nightDetails.map((detail) => (detail.date === TODAY ? { ...detail, ...change } : detail));

function session(id: string, start: string, end: string, minutesAsleep: number): SleepSession {
  return { id, start: at(start), end: at(end), minutesAsleep, processed: true };
}

function nightOf(sessions: SleepSession[], stages: readonly SleepStage[]) {
  return view(
    withChange({
      sleep: [...pastNights, ...sessions],
      nightDetails: detailsWith({ stages, stageMinutes: null }),
    }),
  );
}

const stage = (name: StageName, start: string, end: string): SleepStage => ({
  name,
  start: at(start).at,
  end: at(end).at,
});

test("sums up the sample night, joined and as its longest part", () => {
  const { status, joined, split } = view(withChange({}));
  expect(status).toBe("ok");
  expect(plainText(joined.sentence)).toBe(
    "Bạn ngủ 6\u00a0giờ 15\u00a0phút, thiếu 1\u00a0giờ. Ngủ sâu 58\u00a0phút, như mọi khi.",
  );
  expect(joined.joinText).toBe("Tỉnh 8\u00a0phút lúc 2:46, đã nối lại");
  expect(joined.tiles.map(({ time }) => time)).toEqual([
    "58\u00a0phút",
    "1\u00a0giờ 22\u00a0phút",
    "3\u00a0giờ 55\u00a0phút",
    "28\u00a0phút",
  ]);
  expect(plainText(split?.sentence ?? [])).toBe(
    "Đoạn dài nhất 3\u00a0giờ 23\u00a0phút, từ 2:54. Ngủ sâu 12\u00a0phút, phần lớn ở đoạn trước.",
  );
  expect(split?.tiles.map(({ time, compared }) => [time, compared])).toEqual([
    ["12\u00a0phút", "cả đêm 58\u00a0phút"],
    ["1\u00a0giờ 10\u00a0phút", "cả đêm 1\u00a0giờ 22\u00a0phút"],
    ["2\u00a0giờ 1\u00a0phút", "cả đêm 3\u00a0giờ 55\u00a0phút"],
    ["14\u00a0phút", "cả đêm 28\u00a0phút"],
  ]);
});

test("compares with the middle of earlier settled nights only", () => {
  const odd = { deep: 500, rem: 500, light: 500, awake: 500 };
  const yesterday = addDays(TODAY, -1);
  const usualDeep = (processed: boolean) => {
    const sleep = sample.sleep.map((night) =>
      night.id === `mau-${yesterday}` ? { ...night, processed } : night,
    );
    const nightDetails = sample.nightDetails.map((detail, index) =>
      index >= 16 && detail.date < yesterday
        ? { ...detail, stageMinutes: { deep: 60, rem: 90, light: 250, awake: 9 } }
        : { ...detail, stageMinutes: detail.date >= yesterday ? odd : null },
    );
    return view(withChange({ sleep, nightDetails })).joined.tiles[0]?.compared;
  };
  expect(usualDeep(true)).toBe("thường 1\u00a0giờ");
  expect(usualDeep(false)).toBeNull();
});

const deepSentence = (minutes: number) => {
  const stageMinutes = { deep: minutes, rem: 80, light: 200, awake: 9 };
  return plainText(
    view(withChange({ nightDetails: detailsWith({ stageMinutes }) })).joined.sentence,
  );
};

test("says how far deep sleep is from usual when it is outside the band", () => {
  expect(deepSentence(20)).toContain("Ngủ sâu 20\u00a0phút, ít hơn mọi khi 45\u00a0phút.");
  expect(deepSentence(110)).toContain("nhiều hơn mọi khi 45\u00a0phút.");
  expect(deepSentence(0)).toContain("Vòng không ghi được ngủ sâu.");
});

test("keeps the pill to the night and says when a nap is counted", () => {
  const nap = { ...session("nap", "13:00", "13:45", 40), processed: true };
  const sentence = plainText(view(withChange({ sleep: [...sample.sleep, nap] })).joined.sentence);
  expect(sentence).toContain(
    "Bạn ngủ 6\u00a0giờ 15\u00a0phút, thêm giấc ngày thì thiếu 20\u00a0phút.",
  );
});

test("has a state for a night that is missing, unclear or still being worked on", () => {
  const missing = readSleepNight(withChange({ sleep: pastNights }));
  expect(missing).toMatchObject({ status: "no-night", sentence: ["Chưa có số của đêm qua."] });
  const changed = (change: Partial<SleepSession>) =>
    readSleepNight(
      withChange({
        sleep: sample.sleep.map((night) => (isLastNight(night) ? { ...night, ...change } : night)),
      }),
    );
  expect(changed({ minutesAsleep: null })).toMatchObject({ status: "no-minutes" });
  const provisional = changed({ processed: false });
  expect(provisional.status).toBe("provisional");
  expect("joined" in provisional && plainText(provisional.joined.sentence)).toBe(
    "Bạn ngủ chừng 6\u00a0giờ 15\u00a0phút, Google còn đang tính.",
  );
});

test("carries the state of the connection", () => {
  const expired = { status: "sign-in-expired", lastSyncAt: null } as const;
  expect(readSleepNight(withChange({ healthConnection: expired })).freshness).toBe("expired");
  const never = { status: "never-connected" } as const;
  expect(readSleepNight(withChange({ healthConnection: never, sleep: [] }))).toMatchObject({
    status: "no-night",
    freshness: "never",
    sentence: ["Chưa có đêm nào để xem."],
  });
});

test("compares nothing during the first two weeks", () => {
  const { status, joined } = view(
    withChange({
      sleep: sample.sleep.slice(-11),
      nightDetails: sample.nightDetails.slice(-10),
    }),
  );
  expect(status).toBe("learning");
  expect(plainText(joined.sentence)).toBe(
    "Bạn ngủ 6\u00a0giờ 15\u00a0phút, thiếu 1\u00a0giờ. Ngủ sâu 58\u00a0phút. Thêm 5 đêm nữa là so được với mọi khi.",
  );
  expect(joined.tiles.every(({ compared }) => compared === null)).toBe(true);
});

test("shows no chart and no split without the order of the stages", () => {
  const { joined, split, note } = view(withChange({ nightDetails: detailsWith({ stages: null }) }));
  expect(joined.timeline).toBeNull();
  expect(joined.tiles).toHaveLength(4);
  expect(split).toBeNull();
  expect(note).toBe("Chưa có diễn biến từng giai đoạn trong đêm.");
  expect(view(withChange({ nightDetails: [] })).joined.tiles).toEqual([]);
});

test("offers no split for a night in one piece", () => {
  const { joined, split } = nightOf(
    [session("one", "00:10", "07:10", 420)],
    [stage("light", "00:10", "07:10")],
  );
  expect(split).toBeNull();
  expect(joined.joinText).toBeNull();
  expect(joined.timeline?.cycles).toHaveLength(1);
  expect(joined.timeline?.headline).toEqual(["Đêm qua có chừng", "1 chặng ngủ"]);
});

test("splits off a longest part that comes first, and cuts a stage at its edge", () => {
  const { split } = nightOf(
    [session("one", "00:00", "05:00", 300), session("two", "05:30", "07:00", 90)],
    [stage("deep", "00:00", "01:00"), stage("light", "01:00", "07:00")],
  );
  expect(plainText(split?.sentence ?? [])).toBe(
    "Đoạn dài nhất 5\u00a0giờ, đến 5:00. Ngủ sâu 1\u00a0giờ, phần lớn ở đoạn này.",
  );
  expect(split?.timeline?.headline[0]).toBe("Phần mờ là sau 5:00,");
  expect(split?.tiles.map(({ time }) => time)).toEqual([
    "1\u00a0giờ",
    "0\u00a0phút",
    "4\u00a0giờ",
    "0\u00a0phút",
  ]);
});

test("names a longest part in the middle of three", () => {
  const { joined, split } = nightOf(
    [
      session("one", "00:00", "01:00", 60),
      session("two", "01:30", "05:00", 210),
      session("three", "05:30", "07:00", 90),
    ],
    [stage("deep", "00:00", "01:00"), stage("light", "01:30", "07:00")],
  );
  expect(joined.joinText).toBe("Tỉnh 2 lần, đã nối lại");
  expect(split?.joinText).toBe("Đang tính riêng ba đoạn");
  expect(plainText(split?.sentence ?? [])).toBe(
    "Đoạn dài nhất 3\u00a0giờ 30\u00a0phút, từ 1:30 đến 5:00. Đoạn này không có ngủ sâu.",
  );
});

test("writes clock times where the user slept, across midnight", () => {
  const tokyo = sample.sleep.map((night) => ({
    ...night,
    start: { ...night.start, offsetMinutes: 540 },
    end: { ...night.end, offsetMinutes: 540 },
  }));
  const { timeline } = view(withChange({ sleep: tokyo })).joined;
  expect([timeline?.start, timeline?.end]).toEqual(["1:48", "8:31"]);
  expect(timeline?.cycles.map(({ start }) => start)).toEqual(["1:48", "3:26", "5:14", "6:55"]);
});

test("describes the picked stage or cycle", () => {
  const { joined, split } = view(withChange({}));
  if (!joined.timeline || !split?.timeline) throw new Error("the sample has a chart");
  const { timeline } = joined;
  expect(describePick(timeline, { view: "cycles", cycle: null })).toMatchObject({
    title: "Đầu đêm ngủ sâu,",
    isPicked: false,
  });
  expect(describePick(timeline, { view: "cycles", cycle: 0 })).toEqual({
    title: "Chặng 1, đến 1:26",
    detail: "nông 54\u00a0phút, thức 6\u00a0phút",
    isPicked: true,
  });
  const deep = { view: "whole", stage: "deep" } as const;
  expect(describePick(timeline, deep)).toMatchObject({
    title: "Ngủ sâu 3 lần",
    detail: "lâu nhất 26\u00a0phút",
  });
  expect(describePick(split.timeline, deep).title).toBe("Ngủ sâu 1 lần");
  const noDreams = { ...timeline, spells: timeline.spells.filter(({ name }) => name !== "rem") };
  expect(describePick(noDreams, { view: "whole", stage: "rem" })).toMatchObject({
    title: "Ngủ mơ",
    detail: "không có lần nào",
  });
});

test("dims a cycle's stage only when none of it is counted", () => {
  const cycles = view(withChange({})).split?.timeline?.cycles ?? [];
  expect(cycles.map(({ rem, deep }) => [rem.isCounted, deep.isCounted])).toEqual([
    [false, false],
    [true, false],
    [true, true],
    [true, true],
  ]);
});
