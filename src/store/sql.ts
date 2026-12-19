// The one database interface the app uses. PGlite (tests, local dev) and the
// Neon serverless Pool (production) both satisfy it: query(text, params) →
// { rows }. Every state change is a single statement, so no interactive
// transactions are needed.
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export const SCHEMA: string[] = [
  `create table if not exists people (
     id text primary key,
     realm text not null,
     chat_id text,
     service text,
     opted_out boolean not null default false,
     created_at timestamptz not null,
     updated_at timestamptz not null
   )`,
  `create table if not exists rounds (
     id text primary key,
     code text not null unique,
     realm text not null,
     kind text not null default 'normal',
     host_id text not null,
     phase text not null,
     duration_minutes integer not null,
     created_at timestamptz not null,
     wrapped_at timestamptz,
     reveal_at timestamptz,
     confession_at timestamptz,
     confession_deadline timestamptz,
     result_at timestamptz,
     player_count integer,
     yes_count integer not null default 0,
     no_count integer not null default 0,
     result_n integer,
     result_k integer
   )`,
  `create index if not exists rounds_phase_idx on rounds (realm, phase)`,
  // No answer column on purpose: Peekless stores whether someone answered,
  // never what they answered. Only the round's YES/NO totals exist.
  `create table if not exists players (
     round_id text not null references rounds(id),
     person_id text not null,
     seat integer not null,
     name text not null,
     gift text,
     wrap text not null,
     joined_at timestamptz not null,
     answered_at timestamptz,
     primary key (round_id, person_id),
     unique (round_id, seat)
   )`,
  `create table if not exists events (
     event_id text primary key,
     received_at timestamptz not null
   )`,
  `create table if not exists turns (
     id bigint generated always as identity primary key,
     at timestamptz not null,
     realm text not null,
     direction text not null,
     role text not null,
     text text not null,
     latency_ms integer
   )`,
];

export async function migrate(sql: Sql): Promise<void> {
  for (const statement of SCHEMA) {
    try {
      await sql.query(statement);
    } catch (e) {
      // Two cold starts creating the same table at once: the loser retries once.
      await new Promise((r) => setTimeout(r, 200));
      await sql.query(statement).catch(() => {
        throw e;
      });
    }
  }
}
