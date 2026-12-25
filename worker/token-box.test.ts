// @vitest-environment node
import { expect, test } from "vitest";
import { ANNA, BINH, createApp } from "#worker/test-helpers.ts";
import { hasTokenKey, openToken, sealToken } from "#worker/token-box.ts";

const owner = { userId: ANNA, purpose: "health" } as const;

test("opens only with the same key, person and purpose", async () => {
  const { config } = createApp();
  const sealed = await sealToken(config, owner, "refresh-token");
  expect(await openToken(config, owner, sealed)).toBe("refresh-token");
  await expect(openToken(config, { ...owner, userId: BINH }, sealed)).rejects.toThrow();
  await expect(openToken(config, { ...owner, purpose: "calendar-1" }, sealed)).rejects.toThrow();
  const other = createApp({ TOKEN_KEY: Buffer.alloc(32, 8).toString("base64") }).config;
  await expect(openToken(other, owner, sealed)).rejects.toThrow();
});

test("the same token never looks the same twice", async () => {
  const { config } = createApp();
  expect(await sealToken(config, owner, "a")).not.toBe(await sealToken(config, owner, "a"));
});

test.each(["", "not base64!", Buffer.alloc(16).toString("base64")])(
  "does not accept %j as a key",
  (key) => {
    expect(hasTokenKey(createApp({ TOKEN_KEY: key }).config)).toBe(false);
  },
);
