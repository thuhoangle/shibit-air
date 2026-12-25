import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const MIGRATIONS = new URL("../migrations/", import.meta.url);

/** Runs the Worker's real SQL on in-memory SQLite, behind the few D1 methods it uses. */
export function createFakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql"));
  for (const name of files.toSorted()) sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));

  const prepare = (sql: string, values: SQLInputValue[] = []) => {
    const all = async () => ({ results: sqlite.prepare(sql).all(...values) });
    return {
      bind: (...bound: SQLInputValue[]) => prepare(sql, bound),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
      all,
      run: all,
    };
  };
  const batch = async (statements: ReturnType<typeof prepare>[]) => {
    sqlite.exec("BEGIN");
    try {
      const results = await Promise.all(statements.map((statement) => statement.all()));
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  };
  return { sqlite, db: { prepare, batch } as unknown as D1Database };
}
