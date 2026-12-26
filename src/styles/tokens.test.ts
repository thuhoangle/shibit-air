import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const tokens = readFileSync(new URL("tokens.css", import.meta.url), "utf8");

const blocks = [...tokens.matchAll(/((?:\[data-theme="\w+"\],?\s*)+)\{([^}]*)\}/g)];
const themesIn = (selector = "") =>
  [...selector.matchAll(/data-theme="(\w+)"/g)].map(([, theme = ""]) => theme);

function valueOf(theme: string, property: string): string {
  const values = blocks.flatMap(([, selector, body = ""]) => {
    const value = new RegExp(`${property}:([^;]*);`).exec(body)?.[1];
    return value !== undefined && themesIn(selector).includes(theme) ? [value.trim()] : [];
  });
  return values.at(-1) ?? "";
}

const themes = [...new Set(blocks.flatMap(([, selector]) => themesIn(selector)))];

test.each(themes)("the %s sky starts in the colour of the strip behind the clock", (theme) => {
  const base = valueOf(theme, "--sky-base") || valueOf(theme, "--sky");
  const top = valueOf(theme, "--sky-top");
  expect(top).toMatch(/^#[\da-f]{6}$/);
  expect(base).toMatch(new RegExp(`linear-gradient\\(\\s*180deg,\\s*${top} 0,`));
});

test.each(themes.filter((theme) => valueOf(theme, "--glow")))(
  "nothing shows above the strip colour at the top of the %s sky",
  (theme) => {
    expect(valueOf(theme, "--sky")).toMatch(/^linear-gradient\(\s*var\(--sky-top\) 0,/);
  },
);
