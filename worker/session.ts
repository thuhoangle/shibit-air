import { cookie, readCookie } from "#worker/cookies.ts";
import { isRandomText, randomText, sha256 } from "#worker/random.ts";

const SESSION_COOKIE = "__Host-session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;

/** Returns the cookie that keeps this browser signed in for thirty days. */
export async function openSession(db: D1Database, userId: string): Promise<string> {
  const token = randomText();
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
    db
      .prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
      .bind(await sha256(token), userId, now + SESSION_SECONDS * 1000),
  ]);
  return cookie(SESSION_COOKIE, token, SESSION_SECONDS);
}

function tokenOf(request: Request): string | null {
  const token = readCookie(request, SESSION_COOKIE);
  return token !== null && isRandomText(token) ? token : null;
}

/** Ends this browser's session, and returns the cookie that makes the browser forget it. */
export async function closeSession(db: D1Database, request: Request): Promise<string> {
  const token = tokenOf(request);
  if (token !== null) {
    await db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256(token))
      .run();
  }
  return cookie(SESSION_COOKIE, "", 0);
}

export async function readSession(db: D1Database, request: Request): Promise<string | null> {
  const token = tokenOf(request);
  if (token === null) return null;
  const session = await db
    .prepare("SELECT user_id AS userId FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await sha256(token), Date.now())
    .first<{ userId: string }>();
  return session?.userId ?? null;
}
