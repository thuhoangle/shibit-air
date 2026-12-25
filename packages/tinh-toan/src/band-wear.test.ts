import { expect, test } from "vitest";
import { type WornStretch, readNightWear } from "./band-wear.ts";

const at = (text: string) => Date.parse(`2026-12-${text}:00+07:00`);
const night = { start: at("24T23:00"), end: at("25T07:00") };
const checkedFrom = at("24T02:00");
const stretch = (start: string, end: string): WornStretch => [at(start), at(end)];
const read = (worn: readonly WornStretch[], bandSyncAt: number | null = null) =>
  readNightWear({ night, worn, checkedFrom, bandSyncAt });

test("a night with readings is worn", () => {
  expect(read([stretch("24T08:00", "25T08:00")])).toEqual({ status: "worn" });
  expect(read([stretch("24T08:00", "25T01:00"), stretch("25T02:00", "25T08:00")])).toEqual({
    status: "worn",
  });
});

test("a night between two readings was not recorded, and the gap keeps its real edges", () => {
  expect(read([stretch("24T08:00", "24T22:10"), stretch("25T09:35", "25T10:00")])).toEqual({
    status: "not-recorded",
    from: at("24T22:10"),
    to: at("25T09:35"),
  });
});

const until = (end: string) => read([stretch("24T08:00", end), stretch("25T07:00", "25T08:00")]);

test("a gap of half the night is enough, a minute less is not", () => {
  expect(until("25T03:00").status).toBe("not-recorded");
  expect(until("25T03:01").status).toBe("worn");
});

test("without a later reading only the band's own sync can tell", () => {
  const evening = [stretch("24T08:00", "24T22:40")];
  expect(read(evening)).toEqual({ status: "not-synced", since: at("24T22:40") });
  expect(read(evening, at("24T22:45"))).toEqual({ status: "not-synced", since: at("24T22:45") });
  expect(read(evening, at("25T07:30"))).toEqual({
    status: "not-recorded",
    from: at("24T22:40"),
    to: null,
  });
});

test("knows nothing without any reading or sync", () => {
  expect(read([])).toEqual({ status: "not-synced", since: null });
  expect(read([], at("25T07:30"))).toEqual({ status: "not-recorded", from: null, to: null });
});

test("a band first put on in the morning has no start of the gap", () => {
  expect(read([stretch("25T12:20", "25T13:00")])).toEqual({
    status: "not-recorded",
    from: null,
    to: at("25T12:20"),
  });
});

test("refuses a share that is not a number", () => {
  const input = { night, worn: [], checkedFrom, bandSyncAt: null };
  expect(() => readNightWear(input, { minimumGapShare: Number.NaN })).toThrow(RangeError);
});
