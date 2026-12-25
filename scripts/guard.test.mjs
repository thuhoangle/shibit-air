import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, test } from "node:test";

const NOREPLY = "1+ban@users.noreply.github.com";
// Joined at run time so that this file does not trip the guard itself.
const REAL_ADDRESS = ["ai-do", "gmail.com"].join("@");
const HOME_PATH = ["", "Users", "ai-do", "Documents"].join("/");
const LINUX_PATH = ["", "home", "ai-do", "app"].join("/");
const WINDOWS_PATH = ["C:", "Users", "ai-do"].join("\\");
// A NUL byte makes git treat the file as binary, as it does with a real database or picture.
const BINARY = "SQLite format 3\0\u0001";
const CLIENT_SECRET = ["GOCSPX", "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9v"].join("-");
const GITHUB_TOKEN = ["ghp", "x7Kq2mZ9bT4vW8nR3cY6pL1sD5fG0hJ2aE4u"].join("_");

let folder;
let remote;

const git = (...parts) => spawnSync("git", parts, { cwd: folder, encoding: "utf8" });
const mustGit = (...parts) => {
  const result = git(...parts);
  assert.equal(result.status, 0, result.stderr);
};

function commit(path, text, ...options) {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), text);
  mustGit("add", "--force", path);
  return git("commit", "--message", "Thử", ...options);
}

function assertRefused(result, reason) {
  assert.notEqual(result.status, 0, "the guard let it through");
  assert.match(result.stdout + result.stderr, reason);
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "guard-"));
  remote = mkdtempSync(join(tmpdir(), "guard-remote-"));
  execFileSync("git", ["init", "--quiet", "--bare", remote]);
  mustGit("init", "--quiet", "--initial-branch", "thu");
  for (const path of [".githooks", "scripts/guard.sh", ".gitleaks.toml", ".gitleaks-private.toml"]) {
    cpSync(path, join(folder, path), { recursive: true });
  }
  mustGit("config", "user.name", "ban");
  mustGit("config", "user.email", NOREPLY);
  mustGit("config", "core.hooksPath", ".githooks");
  mustGit("remote", "add", "origin", remote);
});

test("lets ordinary work through, commit and push", () => {
  assert.equal(commit("a.ts", "export const a = 'ban@example.test';\n").status, 0);
  assert.equal(commit(".dev.vars.example", "TOKEN_KEY=\n").status, 0);
  assert.equal(commit("tsconfig.worker.json", "{}\n").status, 0);
  assert.equal(commit("packages/tinh-toan/package.json", "{}\n").status, 0);
  const ordinary = "/icon@2x.png git@github.com:a/b.git foo@1.0.0-beta.next /home";
  assert.equal(commit("b.md", `${ordinary}\n`).status, 0);
  mustGit("tag", "--annotate", "v1", "--message", "Bản đầu");
  mustGit("push", "origin", "thu", "v1");
  mustGit("push", "origin", "--delete", "thu");
});

for (const [name, path, text, rule] of [
  ["a GitHub token", "a.ts", `const t = "${GITHUB_TOKEN}";\n`, /github-pat/],
  ["a Google client secret", "a.ts", `const s = "${CLIENT_SECRET}";\n`, /google-client-secret/],
  ["a home path", "a.md", `Xem ${HOME_PATH}/a.txt\n`, /home-path/],
  ["a home path without a slash after it", "a.md", `cd ${HOME_PATH.replace("/Documents", "")}\n`, /home-path/],
  ["a home path in an editor link", "a.md", `vscode://file${HOME_PATH}\n`, /home-path/],
  ["a Linux home path", "a.md", `cd ${LINUX_PATH}/\n`, /home-path/],
  ["a Windows home path", "a.md", `${WINDOWS_PATH}\n`, /home-path/],
  ["a home path in a lock file", "package-lock.json", `"file:${HOME_PATH}/y.tgz"\n`, /home-path/],
  ["a real address in a drawing", "a.svg", `<svg><!-- ${REAL_ADDRESS} --></svg>\n`, /email-address/],
  ["a real address behind an inline allow comment", "a.ts", `// ${REAL_ADDRESS} gitleaks:allow\n`, /email-address/],
  ["a real address in a file name", `${REAL_ADDRESS}.md`, "x\n", /email-address/],
  ["a real address", "a.md", `Hỏi ${REAL_ADDRESS}\n`, /email-address/],
  ["local variables", ".dev.vars", "A=1\n", /private-file/],
  ["a database", "x/health.sqlite", BINARY, /private-file/],
  ["a local screenshot", "screenshots/a.png", BINARY, /private-file/],
  ["a calendar export", "lich.ics", "x\n", /private-file/],
  ["a health export as JSON", "src/sleep-2026.json", "{}\n", /private-file/],
  ["a health export named like a config file", ".data/package.json", "{}\n", /private-file/],
  ["a zipped export", "takeout.zip", BINARY, /private-file/],
  ["a spreadsheet", "Giac-ngu.XLSX", BINARY, /private-file/],
]) {
  test(`refuses to commit ${name}`, () => {
    assertRefused(commit(path, text), rule);
  });

  test(`refuses to push ${name} that skipped the commit hook and was deleted later`, () => {
    assert.equal(commit(path, text, "--no-verify").status, 0);
    mustGit("rm", "--quiet", path);
    mustGit("commit", "--quiet", "--message", "Xóa");
    assertRefused(git("push", "origin", "thu"), rule);
  });
}

test("refuses a commit made with a real address", () => {
  mustGit("config", "user.email", REAL_ADDRESS);
  assertRefused(commit("a.ts", "x\n"), /noreply/);
  assert.equal(commit("a.ts", "x\n", "--no-verify").status, 0);
  mustGit("config", "user.email", NOREPLY);
  assertRefused(git("push", "origin", "thu"), /noreply/);
});

test("refuses to rename a file into a private kind", () => {
  commit("a.txt", "ngày,cân\n");
  mustGit("mv", "a.txt", "a.csv");
  assertRefused(git("commit", "--message", "Đổi tên"), /private-file/);
});

test("refuses what was typed while resolving a merge", () => {
  commit("m.md", "gốc\n");
  mustGit("switch", "--quiet", "--create", "khac");
  commit("m.md", "khác\n");
  mustGit("switch", "--quiet", "thu");
  commit("m.md", "thử\n");
  assert.notEqual(git("merge", "khac").status, 0);
  assert.equal(commit("m.md", `${REAL_ADDRESS}\n`, "--no-verify").status, 0);
  assertRefused(git("push", "origin", "thu"), /email-address/);
});

test("refuses an annotated tag with a real address, in its tagger or its message", () => {
  commit("a.ts", "x\n");
  mustGit("tag", "--annotate", "v1", "--message", `Của ${REAL_ADDRESS}`);
  assertRefused(git("push", "origin", "v1"), /email-address/);
  mustGit("-c", `user.email=${REAL_ADDRESS}`, "tag", "--annotate", "v2", "--message", "Hai");
  assertRefused(git("push", "origin", "v2"), /noreply/);
});

test("refuses a real address in a commit message", () => {
  commit("a.ts", "x\n");
  mustGit("commit", "--quiet", "--allow-empty", "--message", `Cảm ơn ${REAL_ADDRESS}`);
  assertRefused(git("push", "origin", "thu"), /email-address/);
});

test("refuses a real address in a branch name", () => {
  commit("a.ts", "x\n");
  assertRefused(git("push", "origin", `thu:refs/heads/${REAL_ADDRESS}`), /email-address/);
});

test("refuses a direct push to master", () => {
  commit("a.ts", "x\n");
  assertRefused(git("push", "origin", "thu:master"), /master/);
});

test("fails on a range that git does not know instead of passing it", () => {
  commit("a.ts", "x\n");
  const result = spawnSync("scripts/guard.sh", ["commits", "khong-co..HEAD"], { cwd: folder });
  assert.notEqual(result.status, 0);
});
