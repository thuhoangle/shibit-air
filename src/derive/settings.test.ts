import { expect, test } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import {
  arcClock,
  arcMinuteAt,
  arcShare,
  dragTo,
  heldNight,
  sleepView,
  startDrag,
  stepped,
} from "#app/derive/settings.ts";
import { arcPoint } from "#app/ui/curve.ts";
import { createSample } from "#shared/sample.ts";
import { DEFAULT_SETTINGS, type Settings } from "#shared/settings.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const LATE_RISER = { ...DEFAULT_SETTINGS, normalWakeMinute: 600 };
const local = (text: string) => Date.parse(`${text}:00+07:00`);

type Case = {
  readonly settings?: Partial<Settings>;
  readonly event?: string;
  readonly now?: string;
  readonly snapshot?: Partial<Snapshot>;
};

function night({ settings, event, now = "2026-12-25T14:12", snapshot }: Case = {}) {
  const sample = createSample();
  const sourceId = sample.calendars[0]?.id ?? "";
  const start = event ? local(event) : 0;
  return readHealth(
    {
      ...sample,
      sampleNow: local(now),
      busyTimes: event ? [{ sourceId, start, end: start + 3_600_000, title: null }] : [],
      settings: { ...LATE_RISER, ...settings },
      ...snapshot,
    },
    0,
  );
}
const early = "2026-12-26T08:00";

test("keeps the same lines at every length of sleep and preparation", () => {
  const breaks = new Set<string>();
  for (let targetMinutes = 360; targetMinutes <= 600; targetMinutes += 15) {
    for (let preparationMinutes = 0; preparationMinutes <= 120; preparationMinutes += 5) {
      const snapshot = createSample();
      const settings = { ...snapshot.settings, targetMinutes, preparationMinutes };
      const { sentence } = sleepView(readHealth({ ...snapshot, settings }, 0));
      breaks.add(sentence.map((part) => (typeof part === "string" ? part : "·")).join(""));
    }
  }
  expect([...breaks]).toEqual(["Bạn muốn ngủ\n· và có\n· chuẩn bị.\nTối ngủ trước ·."]);
});

test("plans around an early event", () => {
  const view = sleepView(night({ event: early }));
  expect(plainText(view.sentence)).toBe(
    "Bạn muốn ngủ 7\u00a0giờ 15\u00a0phút và có 30\u00a0phút chuẩn bị. Tối ngủ trước 0:15.",
  );
  expect(view).toMatchObject({
    wakeTime: "7:30",
    reason: "Lịch đầu 8:00",
    eventTime: "8:00",
    night: { bed: 255, wake: 690, event: 720 },
    remark: null,
  });
});

test("uses the usual wake time without an early event, and says why", () => {
  const free = sleepView(night());
  expect(free).toMatchObject({ wakeTime: "10:00", reason: "Không có lịch sớm", eventTime: null });
  expect(free.night).toEqual({ bed: 405, wake: 840, event: null });
  expect(sleepView(night({ event: "2026-12-26T15:00" })).reason).toBe("Không có lịch sớm");
  expect(sleepView(night({ snapshot: { calendars: [] } })).reason).toBe("Giờ dậy quen");
});

test("does not promise a free morning while one calendar was never read", () => {
  const [first, ...others] = createSample().calendars;
  if (!first) throw new Error("the sample has no calendar");
  const calendars = [{ ...first, connection: { status: "blocked" } as const }, ...others];
  expect(others.some(({ isOn }) => isOn)).toBe(true);
  expect(sleepView(night({ snapshot: { calendars } })).reason).toBe("Giờ dậy quen");
});

test("stays calm once the bedtime has passed", () => {
  const view = sleepView(night({ now: "2026-12-26T04:00" }));
  expect(plainText(view.sentence)).toContain("Ngủ luôn được 6\u00a0giờ.");
  expect(view.remark).toContain("Đã qua 2:45");
  const awake = sleepView(night({ now: "2026-12-26T06:45", event: "2026-12-26T07:00" }));
  expect(plainText(awake.sentence)).toContain("Đã tới giờ dậy 6:30.");
});

test("asks to check a wake time before dawn", () => {
  expect(sleepView(night({ event: "2026-12-26T05:00" })).remark).toContain("xem lại lịch đầu");
});

test("keeps times outside the arc at its ends instead of wrapping around", () => {
  const { night: long } = sleepView(
    night({ settings: { normalWakeMinute: 300, targetMinutes: 600 } }),
  );
  expect(long.bed).toBe(-60);
  expect(arcShare(long.bed)).toBe(0);
  expect(arcShare(1000)).toBe(1);
});

test("finds the arc minute under a point, on and off the arc", () => {
  for (const minute of [60, 405, 480, 840]) {
    const [x, y] = arcPoint(arcShare(minute));
    expect(arcMinuteAt(x, y)).toBeCloseTo(minute);
  }
  expect(arcMinuteAt(20, 200)).toBe(0);
  expect(arcMinuteAt(330, 200)).toBe(960);
});

test("changes the target from the bedtime handle, in steps and within limits", () => {
  const drag = startDrag(night({ event: early }), "bed");
  expect(dragTo(drag, 262)).toEqual({ minute: 262, step: 255, change: { targetMinutes: 435 } });
  expect(dragTo(drag, 263)).toEqual({ minute: 263, step: 270, change: { targetMinutes: 420 } });
  expect(dragTo(drag, 0)).toEqual({ minute: 90, step: 90, change: { targetMinutes: 600 } });
  expect(dragTo(drag, 900)).toEqual({ minute: 330, step: 330, change: { targetMinutes: 360 } });
});

test("the bedtime handle starts at the setting when the clocks change that night", () => {
  const snapshot = {
    timeZone: "Europe/Paris",
    sampleNow: Date.parse("2027-03-27T18:00:00+01:00"),
    busyTimes: [],
  };
  const health = night({ settings: { targetMinutes: 435 }, snapshot });
  const drag = startDrag(health, "bed");
  const { bed } = sleepView(health).night;
  expect(dragTo(drag, bed).change).toEqual({ targetMinutes: 435 });
  expect(dragTo(drag, bed + 30).change).toEqual({ targetMinutes: 405 });
});

test("changes the preparation from the wake handle before an early event", () => {
  const drag = startDrag(night({ event: early }), "wake");
  expect(dragTo(drag, 676).change).toEqual({ preparationMinutes: 45 });
  expect(dragTo(drag, 960).change).toEqual({ preparationMinutes: 0 });
});

test("never drags the wake handle across the point where its meaning flips", () => {
  const event = "2026-12-26T10:15";
  const preparing = dragTo(startDrag(night({ event }), "wake"), 960).change;
  expect(preparing).toEqual({ preparationMinutes: 20 });
  expect(sleepView(night({ event, settings: preparing })).eventTime).toBe("10:15");
  const settings = { normalWakeMinute: 480 };
  const waking = dragTo(startDrag(night({ event, settings }), "wake"), 960).change;
  expect(waking).toEqual({ normalWakeMinute: 585 });
  expect(sleepView(night({ event, settings: waking })).eventTime).toBeNull();
});

test("changes the usual wake time from the wake handle on a free day", () => {
  const drag = startDrag(night(), "wake");
  expect(dragTo(drag, 812).change).toEqual({ normalWakeMinute: 570 });
  expect(dragTo(drag, 0).change).toEqual({ normalWakeMinute: 300 });
  expect(dragTo(drag, 960).change).toEqual({ normalWakeMinute: 720 });
});

test("rests on the minute that the saved setting is then drawn at", () => {
  const cases = [
    { event: early, grip: "bed", minute: 301 },
    { event: early, grip: "wake", minute: 676 },
    { event: undefined, grip: "bed", minute: 377 },
    { event: undefined, grip: "wake", minute: 812 },
  ] as const;
  for (const { event, grip, minute } of cases) {
    const at = event ? { event } : {};
    const { step, change } = dragTo(startDrag(night(at), grip), minute);
    expect(sleepView(night({ ...at, settings: change })).night[grip]).toBe(step);
  }
});

test("reads the clock at a minute of the arc, before and after midnight", () => {
  expect([-60, 0, 240, 270, 690].map(arcClock)).toEqual(["19:00", "20:00", "0:00", "0:30", "7:30"]);
});

test("moves the whole night with the wake handle but only the start with the other", () => {
  const plan = { bed: 255, wake: 690, event: 720 };
  expect(heldNight(plan, "wake", 680)).toEqual({ bed: 245, wake: 680, event: 720 });
  expect(heldNight(plan, "bed", 300)).toEqual({ bed: 300, wake: 690, event: 720 });
});

test("steps stop at the limits", () => {
  expect(stepped(DEFAULT_SETTINGS, "normalWakeMinute", 1)).toEqual({ normalWakeMinute: 435 });
  const least = { ...DEFAULT_SETTINGS, preparationMinutes: 0 };
  expect(stepped(least, "preparationMinutes", -1)).toEqual({ preparationMinutes: 0 });
});
