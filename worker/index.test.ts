import { expect, test } from "vitest";
import worker from "#worker/index.ts";

test("answers 404 for an API path that does not exist", () => {
  expect(worker.fetch().status).toBe(404);
});
