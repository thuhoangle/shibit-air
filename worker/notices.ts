import {
  type BedtimePlan,
  type DailyValue,
  type LocalDate,
  type Measure,
  type Stamp,
  earlySignal,
  localDate,
  localMinuteOfDay,
  planBedtime,
} from "tinh-toan";
import { MINUTE_MS, addDays } from "tinh-toan/time.ts";
import { createZone } from "tinh-toan/zone.ts";
import { readSchedule } from "#app/derive/schedule.ts";
import { clockTime } from "#shared/format.ts";
import type { NoticeKind } from "#shared/push.ts";
import { DEFAULT_SETTINGS, type Settings, parseSettings } from "#shared/settings.ts";
import { type CalendarReading, readCalendars, storedCalendars } from "#worker/calendars.ts";
import { type Config, isInvited } from "#worker/config.ts";
import {
  type StoredDevice,
  claimSend,
  forgetDevice,
  forgetSilentPhones,
  listListening,
  releaseSend,
} from "#worker/push-store.ts";
import { type PushMessage, sendPush } from "#worker/web-push.ts";

const RUN_MINUTES = 15;
/** Must match wrangler.jsonc. Apart from the sync, so each run stays within the free CPU time. */
export const NOTICES_CRON = "2,17,32,47 * * * *";

const BEDTIME_LEAD_MS = 60 * MINUTE_MS;
const EVENING_MINUTE = 17 * 60;
const DAYTIME = { from: 8 * 60, to: 20 * 60 } as const;
const HISTORY_DAYS = 45;

/** Others can read the lock screen: no measure, value or time from the calendar in here. */
type Notice = Pick<PushMessage, "title" | "body" | "secondsToLive"> & {
  readonly path: string;
  /** What the notice counts for: one is sent for each day. */
  readonly day: LocalDate;
};
type Moment = { readonly now: Stamp; readonly today: LocalDate; readonly minute: number };

async function readSettings({ DB }: Config, userId: string): Promise<Settings> {
  const row = await DB.prepare("SELECT data FROM settings WHERE user_id = ?")
    .bind(userId)
    .first<{ data: string }>();
  return (row && parseSettings(JSON.parse(row.data))) ?? DEFAULT_SETTINGS;
}

function reasonFor({ wakeSetBy, wake }: BedtimePlan, { calendars }: CalendarReading): string {
  const active = calendars.filter(({ isOn }) => isOn);
  const unread = active.filter(({ connection }) => connection.status !== "ok");
  if (unread.length > 0) {
    // Times of an earlier read may have changed since, so they are not given as a fact.
    const what = unread.length < active.length ? "hết lịch" : "lịch mới nhất";
    return `App chưa đọc được ${what}.`;
  }
  return wakeSetBy === "event" ? "Vì mai có lịch sớm." : `Để dậy ${clockTime(wake)}.`;
}

function planNight(settings: Settings, snapshot: CalendarReading, now: number, timeZone: string) {
  const { targetMinutes, preparationMinutes, normalWakeMinute } = settings;
  const schedule = readSchedule({ snapshot, zone: createZone(timeZone) });
  return planBedtime(
    { now, timeZone, eventStarts: schedule.busy.map(({ start }) => start) },
    { targetMinutes, preparationMinutes, normalWakeMinute },
  );
}

const isDue = ({ bedtime }: BedtimePlan, now: number): boolean =>
  bedtime.at > now && bedtime.at - now <= BEDTIME_LEAD_MS;

/** A night is known by the date it ends on: the event's, as the wake time can fall before midnight. */
async function bedtimeNotice(
  config: Config,
  { userId, timeZone, bedtimeSentOn }: StoredDevice,
  { now: { at: now }, minute }: Moment,
): Promise<Notice | null> {
  const [settings, stored] = await Promise.all([
    readSettings(config, userId),
    storedCalendars(config, userId),
  ]);
  const known = planNight(settings, stored, now, timeZone);
  const day = localDate(known.firstEvent ?? known.wake);
  const evening = createZone(timeZone).instantOf(addDays(day, -1), EVENING_MINUTE);
  if (bedtimeSentOn === day || now < evening) return null;
  // Google is asked before sending, and once an hour in case a new event moved the bedtime forward.
  if (!isDue(known, now) && minute % 60 >= RUN_MINUTES) return null;
  const fresh = await readCalendars(config, userId, now);
  const plan = planNight(settings, fresh, now, timeZone);
  if (!isDue(plan, now)) return null;
  return {
    title: `Tối nay ngủ trước ${clockTime(plan.bedtime)}`,
    body: reasonFor(plan, fresh),
    path: "/",
    secondsToLive: Math.ceil((plan.bedtime.at - now) / 1000),
    day,
  };
}

type DailyRow = Readonly<Record<Measure, number | null>> & { readonly date: LocalDate };

const SELECT_DAILY = `
  SELECT date,
    json_extract(data, '$.summary.hrvMs') AS hrv,
    json_extract(data, '$.summary.restingHeartRate') AS restingHeartRate,
    json_extract(data, '$.summary.breathsPerMinute') AS breathingRate,
    json_extract(data, '$.summary.sleepSkinTemperatureCelsius') AS sleepTemperature
  FROM days WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date`;

async function readDaily({ DB }: Config, userId: string, today: LocalDate) {
  const { results } = await DB.prepare(SELECT_DAILY)
    .bind(userId, addDays(today, -HISTORY_DAYS), today)
    .all<DailyRow>();
  const valuesOf = (measure: Measure): DailyValue[] =>
    results.flatMap((row) => {
      const value = row[measure];
      return value !== null && value > 0 ? [{ date: row.date, value }] : [];
    });
  return {
    hrv: valuesOf("hrv"),
    restingHeartRate: valuesOf("restingHeartRate"),
    breathingRate: valuesOf("breathingRate"),
    sleepTemperature: valuesOf("sleepTemperature"),
  };
}

async function isDismissed({ DB }: Config, userId: string, date: LocalDate): Promise<boolean> {
  const row = await DB.prepare(
    "SELECT date FROM dismissed_alerts WHERE user_id = ? AND date = ? AND rule = 'several-measures'",
  )
    .bind(userId, date)
    .first();
  return row !== null;
}

async function bodyNotice(
  config: Config,
  { userId, bodySentOn }: StoredDevice,
  { today, minute }: Moment,
): Promise<Notice | null> {
  if (bodySentOn === today || minute < DAYTIME.from || minute >= DAYTIME.to) return null;
  const { normalWakeMinute } = await readSettings(config, userId);
  if (minute < normalWakeMinute) return null;
  const signal = earlySignal(await readDaily(config, userId, today), today);
  // Only what the Cảnh báo screen would show when it opens.
  if (signal.status !== "different-from-usual" || !signal.severalTogether) return null;
  if (await isDismissed(config, userId, today)) return null;
  return {
    title: "Hôm nay cơ thể hơi khác mọi ngày",
    body: "Mở app để xem khác ở đâu.",
    path: "/canh-bao",
    secondsToLive: (DAYTIME.to - minute) * 60,
    day: today,
  };
}

const MAKERS = { bedtime: bedtimeNotice, body: bodyNotice } as const;

function momentFor({ timeZone }: StoredDevice, now: number): Moment {
  const stamp = createZone(timeZone).stampAt(now);
  return { now: stamp, today: localDate(stamp), minute: localMinuteOfDay(stamp) };
}

async function settle({ DB }: Config, endpoint: string, kind: NoticeKind, status: number) {
  if (status >= 200 && status < 300) return;
  console.warn("push-refused", status);
  if (status === 404 || status === 410) await forgetDevice(DB, endpoint);
  else await releaseSend(DB, endpoint, kind);
}

async function deliver(
  config: Config,
  device: StoredDevice,
  kind: NoticeKind,
  now: number,
): Promise<void> {
  if (device[kind] !== 1) return;
  const notice = await MAKERS[kind](config, device, momentFor(device, now));
  // Claimed before sending: an answer that gets lost must not lead to a second notification.
  if (!notice || !(await claimSend(config.DB, device.endpoint, kind, notice.day))) return;
  const { path, title, body, secondsToLive } = notice;
  const { origin } = device;
  const message = { title, body, secondsToLive, origin, navigate: `${origin}${path}` };
  const status = await sendPush(config, device, message);
  await settle(config, device.endpoint, kind, status);
}

export async function sendNotices(config: Config, now: number): Promise<void> {
  if (config.DATA_SOURCE !== "real" || !config.PUSH_KEY) return;
  // Dates before yesterday in UTC are over in every time zone.
  const yesterday = addDays(localDate(createZone("UTC").stampAt(now)), -1);
  await forgetSilentPhones(config.DB, yesterday);
  const devices = await listListening(config.DB);
  const sends = devices
    .filter(({ userId }) => isInvited(config, userId))
    .flatMap((device) => [
      deliver(config, device, "bedtime", now),
      deliver(config, device, "body", now),
    ]);
  const results = await Promise.allSettled(sends);
  const failed = results.filter(({ status }) => status === "rejected").length;
  if (failed > 0) throw new Error(`${failed} notifications could not be sent`);
}
