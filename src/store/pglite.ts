import { migrate, type Sql } from "./sql.js";

/** In-process Postgres for tests, the simulator and local dev (dev dependency). */
export async function createMemorySql(): Promise<Sql> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const sql: Sql = {
    async query<T>(text: string, params?: unknown[]) {
      const res = await db.query<T>(text, params as any[]);
      return { rows: res.rows };
    },
  };
  await migrate(sql);
  return sql;
}
