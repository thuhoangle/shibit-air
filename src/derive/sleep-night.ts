import type { SleepBlock, SleepSession } from "tinh-toan";
import { MINUTE_MS } from "tinh-toan/time.ts";
import { type Freshness, freshness } from "#app/derive/connection.ts";
import { type Health, lastSleep } from "#app/derive/health.ts";
import {
  lostNightCard,
  missingSentence,
  readMissingNight,
  syncCard,
} from "#app/derive/missing-night.ts";
import type { Pill, Sentence, SentencePart } from "#app/derive/sentence.ts";
import {
  type SleepCycle,
  findCycles,
  minutesIn,
  stageTotals,
  sumStages,
  tidyStages,
} from "#app/derive/sleep-cycles.ts";
import { MINIMUM_NIGHTS, type Usual, settledNights, usualStage } from "#app/derive/sleep-usual.ts";
import type { TextCard } from "#app/derive/sleep-cards.ts";
import { balanceWords } from "#app/derive/sleep-words.ts";
import { clockTime, duration } from "#shared/format.ts";
import type { SleepStage, StageName } from "#shared/snapshot.ts";

export const STAGE_NAMES: Readonly<Record<StageName, string>> = {
  deep: "Ngủ sâu",
  rem: "Ngủ mơ (REM)",
  light: "Ngủ nông",
  awake: "Thức",
};
const STAGE_ORDER: readonly StageName[] = ["deep", "rem", "light", "awake"];
const COUNT_WORDS: Readonly<Record<number, string>> = { 2: "hai", 3: "ba", 4: "bốn", 5: "năm" };
/** How much of a stage must fall in one half of the night before the screen says so. */
const MOSTLY = 0.6;

export type StageTile = {
  readonly id: StageName;
  readonly name: string;
  readonly time: string;
  /** Null while there are too few nights to compare with. */
  readonly compared: string | null;
};

export type StageSpell = {
  readonly name: StageName;
  /** Places on the night, from 0 at falling asleep to 1 at waking. */
  readonly from: number;
  readonly to: number;
  readonly minutes: number;
  readonly isCounted: boolean;
};

export type CyclePart = { readonly minutes: number; readonly isCounted: boolean };

export type CycleView = {
  readonly start: string;
  readonly end: string;
  readonly rem: CyclePart;
  readonly deep: CyclePart;
  readonly rest: string;
  readonly label: string;
};

export type Timeline = {
  readonly start: string;
  readonly end: string;
  readonly spells: readonly StageSpell[];
  readonly cycles: readonly CycleView[];
  readonly headline: readonly [string, string];
};

/** The night seen as one sleep, or as its longest part alone. */
export type NightFace = {
  readonly sentence: Sentence;
  readonly tiles: readonly StageTile[];
  readonly timeline: Timeline | null;
  readonly joinText: string | null;
};

export type NightView = {
  readonly status: "ok" | "learning" | "provisional";
  readonly freshness: Freshness;
  readonly joined: NightFace;
  /** Null when the night was one sleep, or when its parts cannot be told apart. */
  readonly split: NightFace | null;
  readonly note: string | null;
};

export type SleepNight =
  | NightView
  | {
      readonly status: "no-night" | "no-minutes";
      readonly freshness: Freshness;
      readonly sentence: Sentence;
      readonly card: TextCard | null;
    };

type Night = {
  readonly block: SleepBlock;
  readonly minutes: number;
  readonly stages: readonly SleepStage[];
  readonly cycles: readonly SleepCycle[];
  readonly totals: Readonly<Record<StageName, number>> | null;
  readonly usual: Readonly<Record<StageName, Usual | null>>;
};

type Part = SleepSession & { readonly minutesAsleep: number };

const pill = (minutes: number): Pill => ({ pill: duration(minutes), tone: "screen" });

const isInside = (stage: SleepStage, part: SleepSession | null): boolean =>
  part === null || (stage.start < part.end.at && stage.end > part.start.at);

/** Stage times carry no offset, so each takes the one of the sleep it belongs to. */
function clockIn({ segments }: SleepBlock, at: number): string {
  const segment = segments.findLast(({ start }) => start.at <= at) ?? segments[0];
  return clockTime({ at, offsetMinutes: segment?.start.offsetMinutes ?? 0 });
}

/** Cuts stages at the edges of `part`, so a stage across an edge is counted only inside it. */
function cutAt(stages: readonly SleepStage[], part: SleepSession | null): SleepStage[] {
  if (part === null) return [...stages];
  return stages.flatMap(({ name, start, end }) => {
    const edges = [part.start.at, part.end.at].filter((at) => at > start && at < end);
    const marks = [start, ...edges, end];
    return marks.slice(1).map((mark, index) => ({ name, start: marks[index] ?? start, end: mark }));
  });
}

function shareWithin(stages: readonly SleepStage[], name: StageName, until: number): number {
  const total = minutesIn(stages, name);
  if (total === 0) return 0;
  const before = stages
    .filter(({ start }) => start < until)
    .map((stage) => ({ ...stage, end: Math.min(stage.end, until) }));
  return minutesIn(before, name) / total;
}

/** Only says where deep sleep and dreams gathered when most of them did. */
function pattern(night: Night): Timeline["headline"] {
  const { stages, block, cycles } = night;
  const middle = (block.start.at + block.end.at) / 2;
  const isDeepEarly = shareWithin(stages, "deep", middle) >= MOSTLY;
  const isRemLate =
    minutesIn(stages, "rem") > 0 && shareWithin(stages, "rem", middle) <= 1 - MOSTLY;
  if (isDeepEarly && isRemLate) return ["Đầu đêm ngủ sâu,", "gần sáng thì mơ nhiều"];
  if (isDeepEarly) return ["Ngủ sâu nhiều nhất", "ở nửa đầu đêm"];
  if (isRemLate) return ["Ngủ mơ nhiều nhất", "ở nửa sau đêm"];
  return ["Đêm qua có chừng", `${cycles.length} chặng ngủ`];
}

function placeOf(part: SleepSession, { start, end }: SleepBlock): "first" | "middle" | "last" {
  if (part.end.at >= end.at) return "last";
  return part.start.at <= start.at ? "first" : "middle";
}

function uncountedText(part: SleepSession, block: SleepBlock): string {
  const from = clockTime(part.start);
  const to = clockTime(part.end);
  return { first: `sau ${to}`, middle: `ngoài ${from}–${to}`, last: `trước ${from}` }[
    placeOf(part, block)
  ];
}

const spoken = (name: string, { minutes }: CyclePart): string =>
  minutes > 0 ? `${name} ${minutes} phút` : `không có ${name}`;

function toCycleView(cycle: SleepCycle, index: number, night: Night, part: Part | null): CycleView {
  const read = (name: StageName): CyclePart => {
    const own = cycle.filter((stage) => stage.name === name);
    return {
      minutes: Math.round(minutesIn(own, name)),
      isCounted: own.length === 0 || own.some((stage) => isInside(stage, part)),
    };
  };
  const [rem, deep, light, awake] = [read("rem"), read("deep"), read("light"), read("awake")];
  const start = clockIn(night.block, cycle[0].start);
  const rest = [
    light.minutes > 0 ? `nông ${duration(light.minutes)}` : "",
    awake.minutes > 0 ? `thức ${duration(awake.minutes)}` : "",
  ].filter(Boolean);
  return {
    start,
    end: clockIn(night.block, cycle.at(-1)?.end ?? cycle[0].end),
    rem,
    deep,
    rest: rest.join(", ") || "chỉ có ngủ sâu và mơ",
    label: `Chặng ${index + 1}, từ ${start}, ${spoken("ngủ mơ", rem)}, ${spoken("ngủ sâu", deep)}`,
  };
}

function toTimeline(night: Night, part: Part | null): Timeline | null {
  const { block, stages, cycles } = night;
  if (stages.length === 0) return null;
  const length = block.end.at - block.start.at;
  const place = (at: number) => Math.max(0, Math.min(1, (at - block.start.at) / length));
  return {
    start: clockTime(block.start),
    end: clockTime(block.end),
    spells: cutAt(stages, part).map((stage) => ({
      name: stage.name,
      from: place(stage.start),
      to: place(stage.end),
      minutes: Math.round((stage.end - stage.start) / MINUTE_MS),
      isCounted: isInside(stage, part),
    })),
    cycles: cycles.map((cycle, index) => toCycleView(cycle, index, night, part)),
    headline: part
      ? [`Phần mờ là ${uncountedText(part, block)},`, "đang không tính"]
      : pattern(night),
  };
}

function toTiles(night: Night, part: Part | null): StageTile[] {
  const { totals, usual, stages } = night;
  if (!totals) return [];
  const shown = part
    ? sumStages(cutAt(stages, part).filter((stage) => isInside(stage, part)))
    : totals;
  return STAGE_ORDER.map((id) => {
    const often = usual[id];
    const whole = part ? `cả đêm ${duration(totals[id])}` : null;
    return {
      id,
      name: STAGE_NAMES[id],
      time: duration(shown[id]),
      compared: whole ?? (often && `thường ${duration(often.middle)}`),
    };
  });
}

function deepWords(deep: number, usual: Usual | null): string {
  if (!usual) return ".";
  if (deep >= usual.low && deep <= usual.high) return ", như mọi khi.";
  const by = duration(Math.abs(deep - Math.round(usual.middle)));
  return `, ${deep < usual.low ? "ít" : "nhiều"} hơn mọi khi ${by}.`;
}

function joinedSentence(health: Health, night: Night): Sentence {
  const sleep = lastSleep(health);
  const { totals, usual, minutes } = night;
  const isProvisional = night.block.provisional;
  const deepParts = (deep: number): SentencePart[] =>
    deep < 1
      ? [" Vòng không ghi được ngủ sâu."]
      : [" Ngủ sâu ", pill(deep), deepWords(deep, usual.deep)];
  return [
    isProvisional ? "Bạn ngủ chừng " : "Bạn ngủ ",
    pill(minutes),
    ...("minutes" in sleep ? [balanceWords(sleep)] : []),
    ...(totals && !isProvisional ? deepParts(totals.deep) : []),
  ];
}

function splitSentence(night: Night, part: Part): Sentence {
  const { block, stages } = night;
  const from = clockTime(part.start);
  const to = clockTime(part.end);
  const place = placeOf(part, block);
  const when = { first: `đến ${to}`, middle: `từ ${from} đến ${to}`, last: `từ ${from}` }[place];
  const inside = cutAt(stages, part).filter((stage) => isInside(stage, part));
  const deep = minutesIn(inside, "deep");
  const lead = ["Đoạn dài nhất ", pill(part.minutesAsleep), `, ${when}.`];
  const all = minutesIn(stages, "deep");
  if (all === 0) return lead;
  if (deep < 1) return [...lead, " Đoạn này không có ngủ sâu."];
  const other = { first: "đoạn sau", middle: "các đoạn khác", last: "đoạn trước" }[place];
  const elsewhere = block.segments.length === 2 ? other : "các đoạn khác";
  const where = deep * 2 >= all ? "đoạn này" : elsewhere;
  return [...lead, " Ngủ sâu ", pill(deep), `, phần lớn ở ${where}.`];
}

function joinedText({ segments }: SleepBlock): string | null {
  const [first, second] = segments;
  if (!first || !second) return null;
  if (segments.length > 2) return `Tỉnh ${segments.length - 1} lần, đã nối lại`;
  const gap = Math.round((second.start.at - first.end.at) / MINUTE_MS);
  return gap > 0
    ? `Tỉnh ${duration(gap)} lúc ${clockTime(first.end)}, đã nối lại`
    : "Hai giấc sát nhau, đã nối lại";
}

function longestPart({ block, stages }: Night): Part | null {
  if (block.segments.length < 2 || stages.length === 0) return null;
  const [longest] = block.segments.toSorted(
    (a, b) => b.end.at - b.start.at - (a.end.at - a.start.at),
  );
  if (!longest || longest.minutesAsleep === null) return null;
  return { ...longest, minutesAsleep: longest.minutesAsleep };
}

function splitFace(night: Night, part: Part): NightFace {
  const count = night.block.segments.length;
  return {
    sentence: splitSentence(night, part),
    tiles: toTiles(night, part),
    timeline: toTimeline(night, part),
    joinText: `Đang tính riêng ${COUNT_WORDS[count] ?? count} đoạn`,
  };
}

function missingStages({ totals, stages }: Night): string | null {
  if (stages.length > 0) return null;
  return totals
    ? "Chưa có diễn biến từng giai đoạn trong đêm."
    : "Đêm qua chưa có số từng giai đoạn ngủ.";
}

function readStages(health: Health, block: SleepBlock, minutes: number): Night {
  const detail = health.snapshot.nightDetails.find(({ date }) => date === block.date);
  const stages = tidyStages(detail?.stages ?? []);
  return {
    block,
    minutes,
    stages,
    cycles: findCycles(stages),
    totals: stageTotals(detail),
    usual: {
      deep: usualStage(health, "deep"),
      rem: usualStage(health, "rem"),
      light: usualStage(health, "light"),
      awake: usualStage(health, "awake"),
    },
  };
}

function noNight(health: Health, fresh: Freshness): SleepNight {
  const reason = readMissingNight(health) ?? { status: "unknown" };
  return {
    status: "no-night",
    freshness: fresh,
    sentence: missingSentence(health, reason, "screen"),
    card: lostNightCard(reason) ?? syncCard(reason),
  };
}

export function readSleepNight(health: Health): SleepNight {
  const fresh = freshness(health.snapshot.healthConnection, health.now.at);
  const block = health.nightOn(health.today);
  if (!block) return noNight(health, fresh);
  if (block.minutesAsleep === null) {
    const words = "Vòng có ghi giấc đêm qua, nhưng chưa rõ bạn ngủ bao lâu.";
    return { status: "no-minutes", freshness: fresh, sentence: [words], card: null };
  }
  const night = readStages(health, block, block.minutesAsleep);
  const part = longestPart(night);
  const settled = settledNights(health).length < MINIMUM_NIGHTS ? "learning" : "ok";
  return {
    status: block.provisional ? "provisional" : settled,
    freshness: fresh,
    joined: {
      sentence: joinedSentence(health, night),
      tiles: toTiles(night, null),
      timeline: toTimeline(night, null),
      joinText: joinedText(block),
    },
    split: part && splitFace(night, part),
    note: missingStages(night),
  };
}

export type NightPick =
  | { readonly view: "cycles"; readonly cycle: number | null }
  | { readonly view: "whole"; readonly stage: StageName | null };

export type PickText = {
  readonly title: string;
  readonly detail: string;
  /** False for the sentence shown before anything is picked. */
  readonly isPicked: boolean;
};

/** Every wording `describePick` can give for a night. */
export function pickTexts(timeline: Timeline): PickText[] {
  const stages = Object.keys(STAGE_NAMES) as StageName[];
  const picks: NightPick[] = [
    ...[null, ...timeline.cycles.keys()].map((cycle) => ({ view: "cycles", cycle }) as const),
    ...[null, ...stages].map((stage) => ({ view: "whole", stage }) as const),
  ];
  return picks.map((pick) => describePick(timeline, pick));
}

/** The two lines above the chart. */
export function describePick(timeline: Timeline, pick: NightPick): PickText {
  if (pick.view === "cycles") {
    const cycle = pick.cycle === null ? undefined : timeline.cycles[pick.cycle];
    if (cycle) {
      const title = `Chặng ${(pick.cycle ?? 0) + 1}, đến ${cycle.end}`;
      return { title, detail: cycle.rest, isPicked: true };
    }
    const [title, detail] = timeline.headline;
    return { title, detail, isPicked: false };
  }
  if (pick.stage === null) {
    return { title: "Càng thấp là", detail: "ngủ càng sâu", isPicked: false };
  }
  const { stage } = pick;
  const spells = timeline.spells.filter(({ name, isCounted }) => name === stage && isCounted);
  const name = STAGE_NAMES[stage].replace(" (REM)", "");
  if (spells.length === 0) {
    return { title: name, detail: "không có lần nào", isPicked: true };
  }
  const longest = Math.max(...spells.map(({ minutes }) => minutes));
  const title = `${name} ${spells.length} lần`;
  return { title, detail: `lâu nhất ${duration(longest)}`, isPicked: true };
}
