// @vitest-environment node
import { expect, test } from "vitest";
import { type Page, collect, createRequest } from "google-health/api.ts";

const page = (body: Page["body"]): Page => ({ body, bytes: 10 });
const noWait = async () => {};

function respondWith(...replies: [status: number, body: unknown][]) {
  let calls = 0;
  const fetchImpl = async () => {
    const [status, body] = replies[Math.min(calls, replies.length - 1)] ?? [500, {}];
    calls += 1;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
  return { fetchImpl: fetchImpl as typeof fetch, calls: () => calls };
}

test("follows page tokens to the end and adds up the size", async () => {
  const tokens: (string | undefined)[] = [];
  const result = await collect<number>("dataPoints", async (token) => {
    tokens.push(token);
    return token ? page({ dataPoints: [3] }) : page({ dataPoints: [1, 2], nextPageToken: "next" });
  });
  expect(result).toEqual({ status: "ok", items: [1, 2, 3], bytes: 20, pages: 2 });
  expect(tokens).toEqual([undefined, "next"]);
});

test("reports a response without data points as empty", async () => {
  expect((await collect("dataPoints", async () => page({}))).status).toBe("empty");
});

test("reports a refusal as an error with Google's reason", async () => {
  const details = [{ reason: "SERVICE_DISABLED" }];
  const refusal = { error: { status: "PERMISSION_DENIED", message: "off", details } };
  const { fetchImpl, calls } = respondWith([403, refusal]);
  const request = createRequest("token", fetchImpl, noWait);
  expect(await collect("dataPoints", () => request("dataTypes/sleep/dataPoints"))).toMatchObject({
    status: "error",
    code: "HTTP 403 PERMISSION_DENIED SERVICE_DISABLED",
  });
  expect(calls()).toBe(1);
});

test("reports an error page that is not JSON", async () => {
  const request = createRequest("token", respondWith([502, "<html>"]).fetchImpl, noWait);
  await expect(request("identity")).rejects.toMatchObject({ code: "HTTP 502" });
});

test("retries when Google asks to slow down", async () => {
  const { fetchImpl, calls } = respondWith([429, {}], [200, { dataPoints: [1] }]);
  const result = await createRequest("token", fetchImpl, noWait)("identity");
  expect(result.body).toEqual({ dataPoints: [1] });
  expect(calls()).toBe(2);
});

test("stops retrying after four attempts", async () => {
  const { fetchImpl, calls } = respondWith([503, {}]);
  await expect(createRequest("token", fetchImpl, noWait)("identity")).rejects.toThrow();
  expect(calls()).toBe(4);
});

test("shares eight retries between all reads of one sync", async () => {
  const { fetchImpl, calls } = respondWith([503, {}]);
  const request = createRequest("token", fetchImpl, noWait);
  const reads = await Promise.allSettled(Array.from({ length: 12 }, () => request("identity")));
  expect(reads.every(({ status }) => status === "rejected")).toBe(true);
  expect(calls()).toBe(12 + 8);
});
