import type { Fetched, Request as GoogleRequest } from "google-health/api.ts";
import { between, readDaily, readPoints, readRollup } from "google-health/health.ts";
import {
  type RawHeartRateWindow,
  type RawSleepPoint,
  type RawStepsDay,
  parseSleep,
} from "google-health/parse.ts";
import { addDays, toCivilDate, utcDate } from "google-health/time.ts";
import { type Day, buildDays } from "google-health/worker/day.ts";

const DAYS_BACK = 14;

export interface SyncResult {
  days: Map<string, Day>;
  hasReadSleep: boolean;
  /**
   * Local wake dates, end excluded, whose sleep was read in full. Null when that read failed or
   * found nothing, since an empty answer must not delete two weeks of nights.
   */
  sleepRange: { start: string; end: string } | null;
  failures: string[];
}

type Night = [date: string, sessions: RawSleepPoint[]];

/** Heart rate is the heaviest payload, so each run reads the newest night and fills one gap. */
function chooseNights(points: RawSleepPoint[], stored: Map<string, number>): Night[] {
  const byDate = Map.groupBy(points, (point) => parseSleep(point).wakeDate);
  const [newest, ...older] = [...byDate].toSorted(([a], [b]) => b.localeCompare(a));
  const gap = older.find(([date, sessions]) => stored.get(date) !== sessions.length);
  return [newest, gap].filter((night) => night !== undefined);
}

export async function readDays(
  request: GoogleRequest,
  now: Date,
  storedHeartRate: Map<string, number>,
): Promise<SyncResult> {
  // The Worker does not know the user's time zone, so the range is a day wider on both sides.
  const today = utcDate(now.toISOString());
  const start = addDays(today, -DAYS_BACK);
  const end = addDays(today, 2);
  const failures: string[] = [];
  const sleepReading = readPoints<RawSleepPoint>(
    request,
    "sleep",
    "reconcile",
    between("sleep.interval.civil_end_time", start, end),
  );
  const itemsOf = async <T>(name: string, reading: Promise<Fetched<T>>): Promise<T[]> => {
    const result = await reading;
    if (result.status === "error") failures.push(`${name}: ${result.code}`);
    return result.items;
  };
  const daily = (type: string) => itemsOf(type, readDaily(request, type, start, end));

  const [sleep, hrv, restingHeartRate, spo2, breathing, temperature, steps] = await Promise.all([
    itemsOf("sleep", sleepReading),
    daily("daily-heart-rate-variability"),
    daily("daily-resting-heart-rate"),
    daily("daily-oxygen-saturation"),
    daily("daily-respiratory-rate"),
    daily("daily-sleep-temperature-derivations"),
    itemsOf(
      "steps",
      readRollup<RawStepsDay>(request, "steps/dataPoints:dailyRollUp", {
        range: { start: { date: toCivilDate(start) }, end: { date: toCivilDate(end) } },
        windowSizeDays: 1,
      }),
    ),
  ]);

  const readNight = async (sessions: RawSleepPoint[]) => {
    const readings = await Promise.all(
      sessions.map(async (session) => {
        const { startTime, endTime } = session.sleep.interval;
        const result = await readRollup<RawHeartRateWindow>(
          request,
          "heart-rate/dataPoints:rollUp",
          {
            range: { startTime, endTime },
            windowSize: "60s",
          },
        );
        return { session, result };
      }),
    );
    const failed = readings.map(({ result }) => result).find(({ status }) => status === "error");
    if (failed?.status === "error") {
      failures.push(`heart-rate: ${failed.code}`);
      return [];
    }
    return readings.map(({ session, result }) => ({ session, windows: result.items }));
  };
  const nights = chooseNights(sleep, storedHeartRate);
  const heartRate = (await Promise.all(nights.map(([, sessions]) => readNight(sessions)))).flat();

  const days = buildDays({
    sleep,
    heartRate,
    hrv,
    restingHeartRate,
    spo2,
    breathing,
    temperature,
    steps,
  });
  const { status } = await sleepReading;
  return {
    days,
    hasReadSleep: status !== "error",
    sleepRange: status === "ok" ? { start, end } : null,
    failures,
  };
}
