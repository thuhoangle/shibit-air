import type { DailyValue } from "tinh-toan";
import { addDays } from "tinh-toan/time.ts";
import { describe, expect, test } from "vitest";
import { readAlerts, readAlertsView } from "#app/derive/alerts.ts";
import { type Health, readHealth } from "#app/derive/health.ts";
import { plainText } from "#app/derive/sentence.ts";
import { createSample } from "#shared/sample.ts";
import { ALERT_RULES, type AlertRule } from "#shared/settings.ts";
import type { Snapshot } from "#shared/snapshot.ts";
import { wholeNights } from "#app/test/whole-nights.ts";

const TODAY = "2026-12-25";
const sample = createSample();
const health = (change: Partial<Snapshot> = {}): Health => readHealth({ ...sample, ...change }, 0);
const alertsOf = (rule: AlertRule, from: Health) =>
  readAlerts(from).filter((alert) => alert.rule === rule);
const EMPTY = { hrv: [], restingHeartRate: [], breathingRate: [], sleepTemperature: [] };
const replaceLast = (values: readonly DailyValue[], last: readonly number[]): DailyValue[] => [
  ...values.slice(0, -last.length),
  ...last.map((value, index) => ({ date: addDays(TODAY, index - last.length + 1), value })),
];
const rested = wholeNights(sample.sleep).map((night) => ({ ...night, minutesAsleep: 435 }));
const steady = {
  ...sample.daily,
  hrv: replaceLast(sample.daily.hrv, [47]),
  restingHeartRate: replaceLast(sample.daily.restingHeartRate, [58]),
};
const calm = { daily: steady, sleep: rested };
const sentence = (from: Health) => plainText(readAlertsView(from).sentence);

test("the sample has two alerts, in the order of the rules", () => {
  expect(readAlerts(health())).toEqual([
    {
      rule: "several-measures",
      date: TODAY,
      title: "Tim nghỉ cao, HRV thấp",
      why: "Tim 61, thường 55–60. HRV 38, thường 42–52. Lần trước là 21/12, cũng sau buổi tập tối.",
      act: "Hôm nay đi nhẹ",
    },
    {
      rule: "sleep-owed",
      date: TODAY,
      title: "Thiếu ngủ 7\u00a0giờ 24\u00a0phút",
      why: "Cộng lại trong 14 đêm, so với mục tiêu 7\u00a0giờ 15\u00a0phút mỗi đêm.",
      act: "Ngủ trước 0:15",
    },
  ]);
  expect(sentence(health())).toBe("Hôm nay có 2 điều khác thường nên để ý.");
});

const reasonWith = (change: Partial<Snapshot>) =>
  alertsOf("several-measures", health(change))[0]?.why;

describe("several measures", () => {
  test("the evening workout is mentioned only when both nights followed one", () => {
    const workouts = sample.workouts?.filter(({ id }) => !id.endsWith("12-20")) ?? [];
    expect(reasonWith({ workouts })).toMatch(/Lần trước là 21\/12\.$/);
    expect(reasonWith({ workouts: null })).toMatch(/Lần trước là 21\/12\.$/);
  });

  test("lists breathing and skin temperature with one decimal", () => {
    const { breathingRate, sleepTemperature } = sample.daily;
    const daily = {
      ...EMPTY,
      breathingRate: replaceLast(breathingRate, [16.24]),
      sleepTemperature: replaceLast(sleepTemperature, [35.5]),
    };
    const [alert] = alertsOf("several-measures", health({ daily }));
    expect(alert?.title).toBe("Nhịp thở cao, nhiệt độ da cao");
    expect(alert?.why).toMatch(
      /^Nhịp thở 16,2, thường 13,\d–14,\d\. Nhiệt độ da 35,5°C, thường 3\d,\d–3\d,\d°C\.$/,
    );
  });

  test("a value just outside never prints as if it were inside the band", () => {
    const hrv = sample.daily.hrv.map(({ date }) => ({ date, value: 45.4 }));
    const daily = { ...sample.daily, hrv: replaceLast(hrv, [42.3]) };
    expect(reasonWith({ daily })).toContain("HRV 42, thường 43–48.");
  });
});

const owedAlerts = (shortBy: number) => {
  const sleep = wholeNights(sample.sleep)
    .slice(-14)
    .map((night, index) => ({
      ...night,
      minutesAsleep: index < 5 ? 435 - shortBy : 435,
    }));
  return alertsOf("sleep-owed", health({ sleep }));
};

describe("sleep owed", () => {
  test("starts above five hours, not at five hours", () => {
    expect(owedAlerts(60)).toEqual([]);
    expect(owedAlerts(61)[0]?.title).toBe("Thiếu ngủ 5\u00a0giờ 5\u00a0phút");
  });

  test("counts only recorded nights", () => {
    const sleep = sample.sleep.filter(({ id }) => id !== "mau-2026-12-20");
    expect(alertsOf("sleep-owed", health({ sleep }))[0]?.why).toContain("trong 13 đêm có số");
  });
});

const provisionalView = (first: number, last: number, nights = 14) => {
  const sleep = wholeNights(sample.sleep)
    .slice(-nights)
    .map((night, index) => {
      if (index === nights - 1) return { ...night, minutesAsleep: last, processed: false };
      return { ...night, minutesAsleep: index === 0 ? 435 - first : 435 };
    });
  return readAlertsView(health({ daily: steady, sleep }));
};

describe("sleep owed while last night is provisional", () => {
  test("it cannot raise the alert, and the screen says it is left out", () => {
    const { alerts, gaps } = provisionalView(250, 60);
    expect(alerts).toEqual([]);
    expect(gaps).toEqual(["Đêm qua còn tạm tính nên chưa gồm vào phần thiếu ngủ."]);
  });

  test("the total leaves it out and says so", () => {
    const { alerts, gaps } = provisionalView(310, 700);
    expect(alerts[0]).toMatchObject({
      title: "Thiếu ngủ 5\u00a0giờ 10\u00a0phút",
      why: "Cộng lại trong 13 đêm, so với mục tiêu 7\u00a0giờ 15\u00a0phút mỗi đêm. Chưa gồm đêm qua vì còn tạm tính.",
    });
    expect(gaps).toEqual([]);
  });

  test("it does not count towards the nights needed", () => {
    expect(provisionalView(400, 435, 5).gaps).toEqual([
      "Cần thêm 1 đêm có giờ ngủ để tính thiếu bao nhiêu.",
    ]);
  });
});

const lowHrvAfter = (last: readonly number[]) => {
  const daily = { ...sample.daily, hrv: replaceLast(sample.daily.hrv, last) };
  return alertsOf("low-hrv", health({ daily }));
};

describe("low HRV", () => {
  test("needs three nights in a row", () => {
    expect(lowHrvAfter([47, 37, 36])).toEqual([]);
    expect(lowHrvAfter([38, 37, 36])[0]).toMatchObject({
      title: "HRV thấp 3 đêm liền",
      why: expect.stringContaining("Lần lượt 38, 37, 36 ms."),
    });
  });

  test("high HRV does not count", () => {
    expect(lowHrvAfter([70, 71, 72])).toEqual([]);
  });
});

const bedtimeAlerts = (from: Health) => alertsOf("bedtime", from);
const at = (time: string, change: Partial<Snapshot> = {}) =>
  health({ sampleNow: Date.parse(`2026-12-${time}:00+07:00`), ...change });

describe("bedtime", () => {
  const noCalendar = { calendars: [], busyTimes: [] };

  test("runs from 90 minutes before bedtime until the wake time", () => {
    expect(bedtimeAlerts(at("25T22:44"))).toEqual([]);
    expect(bedtimeAlerts(at("25T22:45"))[0]).toMatchObject({
      title: "Sắp tới giờ ngủ",
      why: "Ngủ lúc 0:15 thì đủ 7\u00a0giờ 15\u00a0phút trước khi dậy lúc 7:30.",
    });
    expect(bedtimeAlerts(at("26T01:00"))[0]).toMatchObject({
      title: "Đã qua giờ ngủ",
      why: "Ngủ ngay thì được 6\u00a0giờ 30\u00a0phút trước khi dậy lúc 7:30.",
    });
    expect(bedtimeAlerts(at("26T07:29"))).toHaveLength(1);
    expect(bedtimeAlerts(at("26T07:30"))).toEqual([]);
  });

  test("does not return once the morning event has started", () => {
    expect(bedtimeAlerts(at("26T08:30"))).toEqual([]);
  });

  test("without a calendar it lasts until the usual wake time", () => {
    expect(bedtimeAlerts(at("26T08:59", noCalendar))).toHaveLength(1);
    expect(bedtimeAlerts(at("26T09:00", noCalendar))).toEqual([]);
  });

  test("stops once that night has been recorded", () => {
    expect(bedtimeAlerts(at("25T07:30", noCalendar))).toEqual([]);
    expect(bedtimeAlerts(at("25T07:30", { ...noCalendar, sleep: [] }))).toHaveLength(1);
  });

  test("a dismissal holds past midnight but not for the next evening", () => {
    const [alert] = bedtimeAlerts(at("25T23:00"));
    const dismissedAlerts = alert ? [alert] : [];
    expect(alert?.date).toBe(TODAY);
    expect(bedtimeAlerts(at("26T00:30", { dismissedAlerts }))).toEqual([]);
    expect(bedtimeAlerts(at("27T02:00", { dismissedAlerts, ...noCalendar }))).toHaveLength(1);
  });

  test("alone it is not called unusual", () => {
    expect(sentence(at("25T23:00", calm))).toBe("Hôm nay có 1 điều nên để ý.");
  });

  test("next to unusual measures it is not counted as unusual", () => {
    const evening = at("25T23:00");
    expect(readAlerts(evening)).toHaveLength(3);
    expect(sentence(evening)).toBe("Hôm nay có 3 điều nên để ý.");
  });
});

describe("dismissing", () => {
  test("hides one alert today and offers it back", () => {
    const one = health({ dismissedAlerts: [{ date: TODAY, rule: "several-measures" }] });
    expect(readAlerts(one).map(({ rule }) => rule)).toEqual(["sleep-owed"]);
    const all = health({ dismissedAlerts: ALERT_RULES.map((rule) => ({ date: TODAY, rule })) });
    expect(readAlertsView(all).dismissedDates).toEqual([TODAY]);
    expect(sentence(all)).toBe("Bạn đã xem hết cảnh báo hôm nay.");
  });

  test("yesterday's dismissal does not count today", () => {
    const dismissedAlerts = [{ date: "2026-12-24", rule: "sleep-owed" as const }];
    expect(readAlerts(health({ dismissedAlerts }))).toHaveLength(2);
  });
});

describe("nothing to show", () => {
  test("fine needs every health rule judged", () => {
    expect(sentence(health(calm))).toBe("Mọi thứ ổn rồi, không còn gì cần để ý.");
    const missingHrv = readAlertsView(
      health({ ...calm, daily: { ...steady, hrv: steady.hrv.slice(0, -1) } }),
    );
    expect(missingHrv.alerts).toEqual([]);
    expect(missingHrv.gaps).toEqual(["Đêm qua chưa có số tim để so với mức quen."]);
    expect(plainText(missingHrv.sentence)).toBe("Chưa đủ số để biết hôm nay có gì khác thường.");
  });

  test.each([
    [1, "Chưa biết đêm qua bạn ngủ bao lâu nên chưa gồm vào phần thiếu ngủ."],
    [9, "Mới có 6 trên 14 đêm có giờ ngủ, nên chưa rõ bạn thiếu ngủ bao nhiêu."],
  ])("with the last %i nights missing, sleep owed is not called judged", (missing, gap) => {
    const view = readAlertsView(health({ daily: steady, sleep: rested.slice(0, -missing) }));
    expect(view.gaps).toEqual([gap]);
    expect(plainText(view.sentence)).toBe("Chưa đủ số để biết hôm nay có gì khác thường.");
  });

  test("missing data is not called fine", () => {
    const view = readAlertsView(health({ daily: EMPTY, sleep: [] }));
    expect(plainText(view.sentence)).toBe("Chưa đủ số để biết hôm nay có gì khác thường.");
    expect(view.gaps).toEqual([
      "Đêm qua chưa có số tim để so với mức quen.",
      "Cần thêm 5 đêm có giờ ngủ để tính thiếu bao nhiêu.",
    ]);
  });

  test("a new user is told how many nights are missing", () => {
    const hrv = sample.daily.hrv.slice(-6);
    const daily = { ...EMPTY, hrv, restingHeartRate: sample.daily.restingHeartRate.slice(-6) };
    const { gaps } = readAlertsView(health({ daily }));
    expect(gaps).toEqual(["Cần thêm 9 đêm có số tim để biết mức quen."]);
  });

  test("a gap stays visible next to a live alert", () => {
    const view = readAlertsView(health({ daily: EMPTY }));
    expect(view.alerts).toHaveLength(1);
    expect(view.gaps).toHaveLength(1);
  });
});
