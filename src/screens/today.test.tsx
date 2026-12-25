// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { createSample } from "#shared/sample.ts";

const answer = vi.fn<() => Response>();

const past = <T extends { date: string }>(values: readonly T[]) =>
  values.filter(({ date }) => date !== "2026-12-25");

beforeEach(() => {
  window.scrollTo = () => {};
  window.history.replaceState(null, "", "/");
  answer.mockImplementation(() => Response.json(createSample()));
  vi.stubGlobal("fetch", async () => answer());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("marks invented numbers as a sample", async () => {
  render(<App />);
  expect(await screen.findByText("Số liệu mẫu")).toBeTruthy();
});

test("leaves the mark out for real numbers and says when they are missing", async () => {
  const { sampleNow: _, ...sample } = createSample();
  answer.mockImplementation(() => Response.json({ ...sample, source: "real", sleep: [] }));
  render(<App />);
  expect(await screen.findByText("Chưa có đêm nào để xem.")).toBeTruthy();
  expect(screen.getByText("Đã có 0 trên 14 ngày")).toBeTruthy();
  expect(screen.queryByText("Số liệu mẫu")).toBeNull();
});

test("tells someone who is not invited, without showing numbers", async () => {
  answer.mockImplementation(() => new Response(null, { status: 403 }));
  render(<App />);
  expect(await screen.findByText("Tài khoản này chưa được mời vào app.")).toBeTruthy();
});

test("offers another try after a failed load", async () => {
  answer.mockImplementationOnce(() => new Response(null, { status: 500 }));
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("Số liệu mẫu")).toBeTruthy();
});

test("opens the matching measure from the numbers in the sentence", async () => {
  render(<App />);
  const link = await screen.findByRole("link", { name: "61" });
  expect(link.getAttribute("href")).toBe("/xu-huong?chi-so=tim-nghi");
  expect(screen.getByRole("link", { name: "38" }).getAttribute("href")).toBe(
    "/xu-huong?chi-so=hrv",
  );
});

test("the first days show the progress once, instead of comparisons", async () => {
  const sample = createSample();
  const sleep = sample.sleep.filter(({ id }) => id >= "mau-2026-12-23");
  answer.mockImplementation(() => Response.json({ ...sample, sleep }));
  render(<App />);
  expect(await screen.findAllByText("Đang học mức quen của bạn")).toHaveLength(1);
  expect(screen.getByText("Đã có 3 trên 14 ngày")).toBeTruthy();
  expect(screen.queryByText("Khác mọi ngày")).toBeNull();
  expect(screen.queryByText(/Hơi cao|Hơi thấp/)).toBeNull();
});

test("a night that was not measured shows the latest one and hides the heart numbers", async () => {
  const sample = createSample();
  const { hrv, restingHeartRate } = sample.daily;
  const daily = { ...sample.daily, hrv: past(hrv), restingHeartRate: past(restingHeartRate) };
  const sleep = sample.sleep.filter(({ id }) => !id.startsWith("mau-2026-12-25"));
  answer.mockImplementation(() => Response.json({ ...sample, daily, sleep }));
  render(<App />);
  expect(await screen.findByText("Đêm gần nhất có số")).toBeTruthy();
  expect(screen.getByText("Sáng thứ Năm 24/12")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Chưa có tim nghỉ và HRV" })).toBeTruthy();
  expect(screen.queryByText("Hôm nay đi nhẹ thôi")).toBeNull();
});
