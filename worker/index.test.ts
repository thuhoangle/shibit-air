import { expect, test } from "vitest";
import worker from "#worker/index.ts";

const get = (path: string) => worker.fetch(new Request(`https://app.test${path}`));

test("serves numbers marked as a sample", async () => {
  expect(await get("/api/snapshot").json()).toMatchObject({ source: "sample" });
});

test("answers 404 for an API path that does not exist", () => {
  expect(get("/api/khac").status).toBe(404);
});
