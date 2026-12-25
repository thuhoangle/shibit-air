// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "#app/app.tsx";
import { createSample } from "#shared/sample.ts";

const answer = vi.fn<() => Response>();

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
  expect(await screen.findAllByText(/Chưa có số của đêm qua/)).not.toHaveLength(0);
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
