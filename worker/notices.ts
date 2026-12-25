import {
  type DailyValue,
  type LocalDate,
  type Measure,
  type Stamp,
  earlySignal,
  localDate,
  localMinuteOfDay,
  planBedtime,
} from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { createZone } from "tinh-toan/zone.ts";
import { readSchedule, scheduleGap } from "#app/derive/schedule.ts";
import { clockTime } from "#shared/format.ts";
import type { NoticeKind } from "#shared/push.ts";
import { DEFAULT_SETTINGS, type Settings, parseSettings } from "#shared/settings.ts";
import { readCalendars } from "#worker/calendars.ts";
import { type Config, isInvited } from "#worker/config.ts";
import {
  type StoredDevice,
  claimSend,
  forgetDevice,
  listListening,
  releaseSend,
} from "#worker/push-store.ts";
import { type PushMessage, sendPush } from "#worker/web-push.ts";

const EVENING = { from: 20 * 60, to: 22 * 60 } as const;
const DAYTIME = { from: 8 * 60, to: 20 * 60 } as const;
const HISTORY_DAYS = 45;

type Notice = Pick<PushMessage, "title" | "body" | "secondsToLive"> & { readonly path: string };
type Moment = { readonly now: Stamp; readonly today: LocalDate; readonly minute: number };

async function readSettings({ DB }: Config, userId: string): Promise<Settings> {
  const row = await DB.prepare("SELECT data FROM settings WHERE user_id = ?")
    .bind(userId)
    .first<{ data: string }>();
  return (row && parseSettings(JSON.parse(row.data))) ?? DEFAULT_SETTINGS;
}

const secondsUntil = (minute: number, limit: number) => (limit - minute) * 60;

async function bedtimeNotice(
  config: Config,
  { userId, timeZone }: StoredDevice,
  { now, minute }: Moment,
): Promise<Notice | null> {
  if (minute < EVENING.from || minute >= EVENING.to) return null;
  const [settings, snapshot] = await Promise.all([
    readSettings(config, userId),
    readCalendars(config, userId, now.at),
  ]);
  const schedule = readSchedule({ snapshot, zone: createZone(timeZone) });
  const eventStarts = schedule.busy.map(({ start }) => start);
  const { targetMinutes, preparationMinutes, normalWakeMinute } = settings;
  const plan = planBedtime(
    { now: now.at, timeZone, eventStarts },
    { targetMinutes, preparationMinutes, normalWakeMinute },
  );
  if (plan.bedtimePassed) return null;
  const usual = scheduleGap(schedule, localDate(plan.wake))
    ? "Theo giờ dậy quen, vì app chưa đọc được lịch."
    : `Để dậy ${clockTime(plan.wake)}.`;
  return {
    title: `Tối nay ngủ trước ${clockTime(plan.bedtime)}`,
    body:
      plan.wakeSetBy === "event" && plan.firstEvent
        ? `Mai ${clockTime(plan.firstEvent)} có lịch.`
        : usual,
    path: "/",
    secondsToLive: secondsUntil(minute, EVENING.to),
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

/** The lock screen can be read by others, so the text names no measure and no value. */
async function bodyNotice(
  config: Config,
  { userId }: StoredDevice,
  { today, minute }: Moment,
): Promise<Notice | null> {
  if (minute < DAYTIME.from || minute >= DAYTIME.to) return null;
  const { normalWakeMinute } = await readSettings(config, userId);
  if (minute < normalWakeMinute) return null;
  const signal = earlySignal(await readDaily(config, userId, today), today);
  if (signal.status !== "different-from-usual") return null;
  return {
    title: "Hôm nay cơ thể hơi khác mọi ngày",
    body: "Mở app để xem khác ở đâu.",
    path: "/canh-bao",
    secondsToLive: secondsUntil(minute, DAYTIME.to),
  };
}

const MAKERS = { bedtime: bedtimeNotice, body: bodyNotice } as const;

function momentFor({ timeZone }: StoredDevice, now: number): Moment {
  const stamp = createZone(timeZone).stampAt(now);
  return { now: stamp, today: localDate(stamp), minute: localMinuteOfDay(stamp) };
}

function isWaiting(device: StoredDevice, kind: NoticeKind, today: LocalDate): boolean {
  const sentOn = kind === "bedtime" ? device.bedtimeSentOn : device.bodySentOn;
  return device[kind] === 1 && sentOn !== today;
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
  const moment = momentFor(device, now);
  if (!isWaiting(device, kind, moment.today)) return;
  const notice = await MAKERS[kind](config, device, moment);
  // Claimed before sending: an answer that gets lost must not lead to a second notification.
  if (!notice || !(await claimSend(config.DB, device.endpoint, kind, moment.today))) return;
  const { path, ...text } = notice;
  const { origin } = device;
  const status = await sendPush(config, device, { ...text, origin, navigate: `${origin}${path}` });
  await settle(config, device.endpoint, kind, status);
}

export async function sendNotices(config: Config, now: number): Promise<void> {
  if (config.DATA_SOURCE !== "real" || !config.PUSH_KEY) return;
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
