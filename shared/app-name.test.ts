import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { APP_NAME } from "#shared/app-name.ts";

test("the home-screen name matches the name inside the app", () => {
  const manifest: unknown = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
  expect(manifest).toMatchObject({ name: APP_NAME, short_name: APP_NAME });
});
