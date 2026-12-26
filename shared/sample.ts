import type { DailyValue, LocalDate, SleepSession, Stamp } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { DEFAULT_SETTINGS } from "#shared/settings.ts";
import type {
  BusyTime,
  HourlySteps,
  NightDetail,
  NightHeartRate,
  SleepStage,
  Snapshot,
  StageName,
  WorkoutRecord,
} from "#shared/snapshot.ts";

const TODAY = "2026-12-25";
const OFFSET_MINUTES = 420;
const MINUTE_MS = 60_000;
const DAYS = 92;
const CYCLE_DAYS = 28;
/** The server cannot remove these; a start logged on top of the sample can be. */
export const SAMPLE_PERIOD_STARTS: readonly LocalDate[] = [
  "2026-09-14",
  "2026-10-12",
  "2026-11-09",
  "2026-12-07",
];

// The last 14 nights, 12/12 to 25/12, are the ones drawn in the approved mockups.
const HRV = [47, 45, 40, 49, 46, 48, 39, 50, 44, 41, 49, 47, 45, 38];
const RESTING = [58, 57, 60, 58, 57, 58, 61, 57, 59, 60, 57, 58, 58, 61];
const ASLEEP = [420, 398, 372, 402, 418, 409, 368, 425, 431, 369, 437, 405, 405, 375];

// The 17 days before them set the usual ranges: HRV 42–52, resting heart rate 55–60.
const HRV_BEFORE = [
  47, 48.6, 46, 51, 45.4, 48.2, 47, 44, 48.4, 45.6, 52, 48, 43, 48.6, 47, 50, 48.8,
];
const RESTING_BEFORE = [59, 58, 60, 57, 58, 59, 57, 56, 58, 56, 57, 56, 56, 56, 56, 56, 56];
const ASLEEP_BEFORE = [
  412, 408, 417, 410, 414, 409, 416, 411, 418, 413, 419, 420, 422, 434, 421, 428, 423,
];

const REM = [94, 86, 80, 88, 92, 87, 79, 93, 95, 81, 97, 88, 87, 82];
const DEEP = [68, 65, 58, 64, 67, 66, 57, 69, 70, 59, 71, 65, 66, 58];
const AWAKE_MINUTES = 9;

/** Last night in order: stage and minutes. The band lost it for 8 minutes from 02:46. */
const LAST_NIGHT: readonly (readonly [StageName, number])[] = [
  ["awake", 6],
  ["light", 24],
  ["deep", 26],
  ["light", 30],
  ["rem", 12],
  ["light", 28],
  ["deep", 20],
  ["light", 32],
  ["awake", 8],
  ["rem", 20],
  ["light", 35],
  ["deep", 12],
  ["light", 30],
  ["rem", 24],
  ["awake", 9],
  ["light", 34],
  ["rem", 26],
  ["light", 22],
  ["awake", 5],
];
const LAST_BEDTIME = -12;
const HEART_STEP = 10;

const TEMPERATURE_CURVE = [
  38, 34, 30, 28, 26, 25, 25, 24, 24, 23, 22, 22, 24, 30, 41, 52, 60, 65, 69, 72, 73, 72, 70, 68,
  64, 58, 50, 42,
];
const USUAL_STEPS = [
  0, 300, 900, 1700, 2400, 2900, 3500, 4400, 4775, 5400, 5900, 6500, 7200, 7700, 7950, 8050, 8100,
];
const STEPS_TODAY = [120, 640, 910, 380, 210, 460, 980, 512];
const FIRST_STEP_HOUR = 6;
const ACTIVE_MINUTES = [22, 35, 0, 28, 6, 34, 18];

const DATES: readonly LocalDate[] = Array.from({ length: DAYS }, (_, index) =>
  addDays(TODAY, index - DAYS + 1),
);

const instant = (date: LocalDate, minute: number): number =>
  Date.parse(`${date}T00:00:00Z`) + (minute - OFFSET_MINUTES) * MINUTE_MS;
const stamp = (date: LocalDate, minute: number): Stamp => ({
  at: instant(date, minute),
  offsetMinutes: OFFSET_MINUTES,
});
const clock = (hour: number, minute = 0): number => hour * 60 + minute;
/** Small repeating variation, centred on zero so medians stay where they are placed. */
const wobble = (index: number, size: number): number => (((index * 7) % 11) - 5) * (size / 5);

function cycleDay(date: LocalDate): number {
  const days = (Date.parse(date) - Date.parse("2026-09-14")) / 86_400_000;
  return (days % CYCLE_DAYS) + 1;
}

function series(
  last: readonly number[],
  before: readonly number[],
  earlier: (date: LocalDate, index: number) => number,
): DailyValue[] {
  const known = [...before, ...last];
  const firstKnown = DAYS - known.length;
  return DATES.map((date, index) => ({
    date,
    value: known[index - firstKnown] ?? earlier(date, index),
  }));
}

const isBeforePeriod = (date: LocalDate): boolean => cycleDay(date) > 16;

function pastBedtime(index: number): number {
  return -32 + wobble(index, 15);
}

function lastNightPart(part: number, from: number, to: number, asleep: number): SleepSession {
  return {
    id: `mau-${TODAY}-${part}`,
    start: stamp(TODAY, from),
    end: stamp(TODAY, to),
    minutesAsleep: asleep,
    processed: true,
  };
}

/** Two parts with a short gap, so the sample also goes through the rule that joins a night. */
const lastNightSessions = (): SleepSession[] => [
  lastNightPart(1, LAST_BEDTIME, clock(2, 46), 172),
  lastNightPart(2, clock(2, 54), clock(6, 31), 203),
];

const asleepByDate = (): DailyValue[] =>
  series(ASLEEP, ASLEEP_BEFORE, (date, index) =>
    Math.round((isBeforePeriod(date) ? 396 : 420) + wobble(index, 10)),
  );

function sleepSessions(): SleepSession[] {
  const past = asleepByDate()
    .slice(0, -1)
    .map(({ date, value }, index) => ({
      id: `mau-${date}`,
      start: stamp(date, pastBedtime(index)),
      end: stamp(date, pastBedtime(index) + value + AWAKE_MINUTES),
      minutesAsleep: value,
      processed: true,
    }));
  return [...past, ...lastNightSessions()];
}

function lastNightStages(): SleepStage[] {
  let minute = LAST_BEDTIME;
  return LAST_NIGHT.map(([name, minutes]) => {
    const start = minute;
    minute += minutes;
    return { name, start: instant(TODAY, start), end: instant(TODAY, minute) };
  });
}

function stageMinutes(index: number, asleep: number): Record<StageName, number> {
  const rem = REM[index] ?? Math.round(88 + wobble(index + REM.length, 6));
  const deep = DEEP[index] ?? Math.round(64 + wobble(index + DEEP.length, 5));
  const awake = index === REM.length - 1 ? 28 : AWAKE_MINUTES;
  return { rem, deep, awake, light: asleep - rem - deep };
}

/** A shallow bowl: the heart slows until `lowest` and speeds up again towards waking. */
function nightHeartRate(
  date: LocalDate,
  bedtime: number,
  minutes: number,
  lowest: { bpm: number; at: number },
): NightHeartRate {
  const steps = Math.floor(minutes / HEART_STEP);
  return {
    start: stamp(date, bedtime),
    stepMinutes: HEART_STEP,
    bpm: Array.from({ length: steps }, (_, step) => {
      const away = (bedtime + (step + 0.5) * HEART_STEP - lowest.at) / minutes;
      return Math.round((lowest.bpm + 30 * away ** 2) * 10) / 10;
    }),
  };
}

function nightDetails(): NightDetail[] {
  const nights = asleepByDate().slice(-31);
  return nights.map(({ date, value }, index) => {
    const isLast = date === TODAY;
    const bedtime = isLast ? LAST_BEDTIME : pastBedtime(DAYS - nights.length + index);
    const span = value + (isLast ? 28 : AWAKE_MINUTES);
    const lowest = isLast
      ? { bpm: 54, at: clock(4, 20) }
      : { bpm: 52 + wobble(index, 2), at: clock(3, 30) + wobble(index, 25) };
    return {
      date,
      longestAwake: isLast
        ? { start: stamp(date, clock(2, 46)), minutes: 8 }
        : { start: stamp(date, clock(3)), minutes: 2 },
      lowestHeartRateAt: stamp(date, lowest.at),
      stages: isLast ? lastNightStages() : null,
      stageMinutes: stageMinutes(index - nights.length + REM.length, value),
      heartRate: nightHeartRate(date, bedtime, span, lowest),
    };
  });
}

function hourlySteps(): HourlySteps[] {
  return DATES.slice(-29).map((date, index) => {
    const hours = Array<number | null>(24).fill(date === TODAY ? null : 0);
    if (date === TODAY) {
      for (let hour = 0; hour < FIRST_STEP_HOUR; hour += 1) hours[hour] = 0;
      for (const [slot, steps] of STEPS_TODAY.entries()) hours[FIRST_STEP_HOUR + slot] = steps;
      return { date, hours };
    }
    const scale = 1 + (index - 13.5) * 0.012;
    for (let slot = 1; slot < USUAL_STEPS.length; slot += 1) {
      const walked = (USUAL_STEPS[slot] ?? 0) - (USUAL_STEPS[slot - 1] ?? 0);
      hours[FIRST_STEP_HOUR + slot - 1] = Math.round(walked * scale);
    }
    return { date, hours };
  });
}

function dailySteps(hourly: readonly HourlySteps[]): DailyValue[] {
  const recent = new Map(
    hourly.map(({ date, hours }) => [date, hours.reduce<number>((sum, n) => sum + (n ?? 0), 0)]),
  );
  return DATES.map((date, index) => ({
    date,
    value: recent.get(date) ?? Math.round((cycleDay(date) <= 5 ? 6300 : 8100) + wobble(index, 400)),
  }));
}

function workout(date: LocalDate, start: number, minutes: number, rest: object): WorkoutRecord {
  return {
    id: `mau-tap-${date}`,
    type: "RUNNING",
    start: stamp(date, start),
    end: stamp(date, start + minutes),
    distanceMeters: null,
    ...rest,
  };
}

const WORKOUTS: readonly WorkoutRecord[] = [
  workout("2026-12-13", clock(20, 30), 30, { distanceMeters: 4600 }),
  workout("2026-12-17", clock(20, 50), 32, { distanceMeters: 4900 }),
  workout("2026-12-20", clock(20, 20), 31, { distanceMeters: 4700 }),
  workout("2026-12-22", clock(17, 30), 28, { type: "BIKING", distanceMeters: 9800 }),
  workout("2026-12-24", clock(20, 40), 34, { distanceMeters: 5200 }),
];

const busy = (
  sourceId: string,
  date: LocalDate,
  start: number,
  minutes: number,
  title: string | null = null,
): BusyTime => ({
  sourceId,
  start: instant(date, start),
  end: instant(date, start + minutes),
  title,
});

const PERSONAL = "mau-ca-nhan";
const WORK = "mau-cong-viec";
const LONG_TITLE = "Rà soát kế hoạch phát hành quý 1 cùng nhóm Thiết kế và Kỹ thuật";

/** Meeting minutes per workday, Monday first. Three earlier weeks repeat the first row. */
const PAST_WEEKS = [
  { monday: "2026-11-23", minutes: [150, 120, 195, 75, 120] },
  { monday: "2026-11-30", minutes: [150, 120, 195, 75, 120] },
  { monday: "2026-12-07", minutes: [150, 120, 195, 75, 120] },
  { monday: "2026-12-14", minutes: [195, 195, 30, 45, 195] },
  { monday: "2026-12-21", minutes: [225, 45, 195, 210] },
];

function busyTimes(): BusyTime[] {
  const past = PAST_WEEKS.flatMap(({ monday, minutes }) =>
    minutes.map((length, day) => busy(WORK, addDays(monday, day), clock(13), length)),
  );
  return [
    ...past,
    busy(WORK, TODAY, clock(9, 30), 15, "Họp nhanh đầu ngày"),
    busy(WORK, TODAY, clock(11), 60, "Xem bản thiết kế mới"),
    busy(WORK, TODAY, clock(15, 30), 90, LONG_TITLE),
    busy(PERSONAL, TODAY, clock(17, 30), 45, "Khám răng"),
    busy(PERSONAL, "2026-12-26", clock(8), 60, "Ăn sáng với bạn"),
    busy(WORK, "2026-12-28", clock(9, 30), 120),
    busy(WORK, "2026-12-29", clock(9, 30), 135),
    busy(WORK, "2026-12-29", clock(13, 30), 180),
    busy(WORK, "2026-12-30", clock(15), 90),
    busy(WORK, "2026-12-31", clock(13), 180),
  ];
}

/**
 * Invented records for one person on 25/12/2026 at 14:12. They pass through the same rules as real
 * data, so every number on screen is calculated.
 */
export function createSample(): Snapshot {
  const now = instant(TODAY, clock(14, 12));
  const hourly = hourlySteps();
  return {
    source: "sample",
    sampleNow: now,
    timeZone: "Asia/Ho_Chi_Minh",
    healthConnection: { status: "ok", lastSyncAt: now },
    bandSyncAt: now,
    bandWear: { checkedFrom: now - 36 * 60 * MINUTE_MS, worn: [[now - 36 * 60 * MINUTE_MS, now]] },
    sleep: sleepSessions(),
    nightDetails: nightDetails(),
    daily: {
      hrv: series(HRV, HRV_BEFORE, (_, index) => 47 + wobble(index, 3)),
      restingHeartRate: series(RESTING, RESTING_BEFORE, (date, index) =>
        Math.round((isBeforePeriod(date) ? 59 : 57) + wobble(index, 1)),
      ),
      breathingRate: series([], [], (_, index) => 14.2 + wobble(index, 0.2)),
      sleepTemperature: series([], [], (date, index) => {
        const curve = TEMPERATURE_CURVE[cycleDay(date) - 1] ?? 40;
        return 33.9 + ((curve - 22) / 51) * 0.45 + wobble(index, 0.02);
      }),
    },
    oxygen: series([], [], (_, index) => 96 + Math.round(wobble(index, 1))),
    steps: dailySteps(hourly),
    hourlySteps: hourly,
    activeMinutes: ACTIVE_MINUTES.map((value, index) => ({
      date: addDays(TODAY, index - ACTIVE_MINUTES.length + 1),
      value,
    })),
    workouts: WORKOUTS,
    calendars: [
      {
        id: PERSONAL,
        label: "personal",
        isOn: true,
        connection: { status: "ok", lastSyncAt: now },
        areNamesAllowed: true,
      },
      {
        id: WORK,
        label: "work",
        isOn: true,
        connection: { status: "ok", lastSyncAt: now },
        areNamesAllowed: true,
      },
    ],
    busyTimes: busyTimes(),
    namedTimes: [],
    periodStarts: SAMPLE_PERIOD_STARTS,
    feelings: [{ date: TODAY, names: ["Mệt"] }],
    dismissedAlerts: [],
    settings: { ...DEFAULT_SETTINGS, normalWakeMinute: 540 },
  };
}
