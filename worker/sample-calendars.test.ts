// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSample } from "#shared/sample.ts";
import { ANNA, BINH, callAs, createApp, snapshotOf, stubNetwork } from "#worker/test-helpers.ts";

beforeEach(stubNetwork);
afterEach(() => {
  vi.unstubAllGlobals();
});

test("the calendars of the sample can be switched and removed, for one person at a time", async () => {
  const { config } = createApp({ DATA_SOURCE: "sample" });
  const sample = createSample();
  const [first, second] = sample.calendars;
  const switchSecond = (isOn: boolean) =>
    callAs(ANNA, config, `PUT /api/calendars/${second?.id}`, { body: { isOn } });

  await switchSecond(false);
  const off = await snapshotOf(ANNA, config);
  expect(off.calendars).toEqual([first, { ...second, isOn: false }]);
  expect(off.busyTimes).toEqual(sample.busyTimes.filter(({ sourceId }) => sourceId === first?.id));

  await switchSecond(true);
  expect((await snapshotOf(ANNA, config)).busyTimes).toEqual(sample.busyTimes);
  await callAs(ANNA, config, `DELETE /api/calendars/${first?.id}`);
  expect((await snapshotOf(ANNA, config)).calendars).toEqual([second]);
  expect(await snapshotOf(BINH, config)).toEqual(sample);
});

test("refuses a calendar it does not know and a switch that is not on or off", async () => {
  const { config } = createApp({ DATA_SOURCE: "sample" });
  const [first] = createSample().calendars;
  const put = async (id: string | undefined, body: unknown) =>
    (await callAs(ANNA, config, `PUT /api/calendars/${id}`, { body })).status;
  expect(await put("unknown", { isOn: true })).toBe(404);
  expect(await put(first?.id, { isOn: "yes" })).toBe(400);
  expect(await snapshotOf(ANNA, config)).toEqual(createSample());
});
