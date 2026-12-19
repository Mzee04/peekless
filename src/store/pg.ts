import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
import { migrate, type Sql } from "./sql.js";
import { Store } from "./store.js";

// Production database: Neon Postgres (Vercel Marketplace) over node-postgres.
// One small pool per function instance; attachDatabasePool lets Vercel close
// idle connections before an instance is suspended. The schema is created on
// the first use of each instance (CREATE TABLE IF NOT EXISTS, so it's cheap).

let cached: { url: string; store: Promise<Store> } | undefined;

export function getPgStore(databaseUrl: string): Promise<Store> {
  if (cached?.url === databaseUrl) return cached.store;
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 3, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 5_000 });
  try {
    attachDatabasePool(pool);
  } catch {
    // Not running on Vercel (local scripts): nothing to attach to.
  }
  const sql: Sql = {
    async query<T>(text: string, params?: unknown[]) {
      const res = await pool.query(text, params as unknown[] | undefined);
      return { rows: res.rows as T[] };
    },
  };
  const store = migrate(sql).then(() => new Store(sql));
  store.catch(() => {
    if (cached?.store === store) cached = undefined; // try again on the next request
  });
  cached = { url: databaseUrl, store };
  return store;
}
