import { randomUUID } from "node:crypto";
import type { Sql } from "./sql.js";

export type Realm = "live" | "sim" | "web";
export type RoundKind = "normal" | "demo";
export type Phase = "lobby" | "wrapped" | "confession" | "done" | "expired";
export type Wrap = "ink" | "sealed";

export interface Person {
  id: string;
  realm: Realm;
  chat_id: string | null;
  service: string | null;
  opted_out: boolean;
}

export interface Round {
  id: string;
  code: string;
  realm: Realm;
  kind: RoundKind;
  host_id: string;
  phase: Phase;
  duration_minutes: number;
  created_at: Date;
  wrapped_at: Date | null;
  reveal_at: Date | null;
  confession_at: Date | null;
  confession_deadline: Date | null;
  result_at: Date | null;
  player_count: number | null;
  yes_count: number;
  no_count: number;
  result_n: number | null;
  result_k: number | null;
}

export interface Player {
  round_id: string;
  person_id: string;
  seat: number;
  name: string;
  gift: string | null;
  wrap: Wrap;
  joined_at: Date;
  answered_at: Date | null;
}

export const MAX_PLAYERS = 12;
const ACTIVE = ["lobby", "wrapped", "confession"];

export class Store {
  constructor(readonly sql: Sql) {}

  /** True the first time an event id is seen (webhook dedupe across instances). */
  async recordEvent(eventId: string, now: Date): Promise<boolean> {
    const { rows } = await this.sql.query(
      `insert into events (event_id, received_at) values ($1, $2) on conflict (event_id) do nothing returning event_id`,
      [eventId, now],
    );
    return rows.length === 1;
  }

  async forgetEvent(eventId: string): Promise<void> {
    await this.sql.query(`delete from events where event_id = $1`, [eventId]);
  }

  async upsertPerson(p: { id: string; realm: Realm; chatId: string; service: string; now: Date; optedOut: boolean | undefined }): Promise<Person> {
    const { rows } = await this.sql.query<Person>(
      `insert into people (id, realm, chat_id, service, opted_out, created_at, updated_at)
       values ($1, $2, $3, $4, coalesce($5::boolean, false), $6, $6)
       on conflict (id) do update set chat_id = excluded.chat_id, service = excluded.service,
         opted_out = coalesce($5::boolean, people.opted_out), updated_at = excluded.updated_at
       returning id, realm, chat_id, service, opted_out`,
      [p.id, p.realm, p.chatId, p.service, p.optedOut ?? null, p.now],
    );
    return rows[0]!;
  }

  async getPeople(ids: string[]): Promise<Map<string, Person>> {
    if (ids.length === 0) return new Map();
    const { rows } = await this.sql.query<Person>(
      `select id, realm, chat_id, service, opted_out from people where id = any($1)`,
      [ids],
    );
    return new Map(rows.map((r) => [r.id, r]));
  }

  async activeRoundFor(personId: string, realm: Realm): Promise<{ round: Round; role: "host" | "player" } | undefined> {
    const { rows } = await this.sql.query<Round & { role: "host" | "player" }>(
      `select r.*, case when r.host_id = $1 then 'host' else 'player' end as role
       from rounds r
       where r.realm = $2 and r.phase = any($3)
         and (r.host_id = $1 or exists (select 1 from players p where p.round_id = r.id and p.person_id = $1))
       order by r.created_at desc limit 1`,
      [personId, realm, ACTIVE],
    );
    const row = rows[0];
    if (!row) return undefined;
    const { role, ...round } = row;
    return { round, role };
  }

  /** Returns undefined if the code is already taken (caller retries). */
  async createRound(r: { code: string; realm: Realm; hostId: string; minutes: number; now: Date; kind?: RoundKind }): Promise<Round | undefined> {
    const { rows } = await this.sql.query<Round>(
      `insert into rounds (id, code, realm, kind, host_id, phase, duration_minutes, created_at)
       values ($1, $2, $3, $4, $5, 'lobby', $6, $7)
       on conflict (code) do nothing returning *`,
      [randomUUID(), r.code, r.realm, r.kind ?? "normal", r.hostId, r.minutes, r.now],
    );
    return rows[0];
  }

  async roundByCode(code: string, realm: Realm): Promise<Round | undefined> {
    const { rows } = await this.sql.query<Round>(`select * from rounds where code = $1 and realm = $2`, [code, realm]);
    return rows[0];
  }

  async getRound(id: string): Promise<Round | undefined> {
    const { rows } = await this.sql.query<Round>(`select * from rounds where id = $1`, [id]);
    return rows[0];
  }

  async listPlayers(roundId: string): Promise<Player[]> {
    const { rows } = await this.sql.query<Player>(`select * from players where round_id = $1 order by seat`, [roundId]);
    return rows;
  }

  /** Adds a player while the round is still in the lobby and not full. */
  async addPlayer(p: { roundId: string; personId: string; name: string; wrap: Wrap; now: Date }): Promise<number | undefined> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { rows } = await this.sql.query<{ seat: number }>(
          `insert into players (round_id, person_id, seat, name, wrap, joined_at)
           select $1, $2, coalesce((select max(seat) from players where round_id = $1), 0) + 1, $3, $4, $5
           where exists (select 1 from rounds where id = $1 and phase = 'lobby')
             and (select count(*) from players where round_id = $1) < $6
           on conflict (round_id, person_id) do nothing
           returning seat`,
          [p.roundId, p.personId, p.name, p.wrap, p.now, MAX_PLAYERS],
        );
        return rows[0]?.seat;
      } catch (e) {
        // Two joins raced for the same seat number: try again.
        if (attempt === 2) throw e;
      }
    }
    return undefined;
  }

  async renamePlayer(roundId: string, personId: string, name: string): Promise<boolean> {
    const { rows } = await this.sql.query(
      `update players set name = $3 where round_id = $1 and person_id = $2
         and exists (select 1 from rounds where id = $1 and phase = 'lobby') returning seat`,
      [roundId, personId, name],
    );
    return rows.length === 1;
  }

  async setGift(roundId: string, personId: string, gift: string): Promise<boolean> {
    const { rows } = await this.sql.query(
      `update players set gift = $3 where round_id = $1 and person_id = $2
         and exists (select 1 from rounds where id = $1 and phase = 'lobby') returning seat`,
      [roundId, personId, gift],
    );
    return rows.length === 1;
  }

  async removePlayer(roundId: string, personId: string): Promise<void> {
    await this.sql.query(`delete from players where round_id = $1 and person_id = $2`, [roundId, personId]);
  }

  /** Atomic phase change: only one caller ever wins a given transition. */
  async transition(roundId: string, from: Phase, to: Phase, set: Partial<Record<keyof Round, unknown>> = {}): Promise<Round | undefined> {
    const keys = Object.keys(set);
    const assignments = keys.map((k, i) => `${k} = $${i + 4}`);
    const { rows } = await this.sql.query<Round>(
      `update rounds set phase = $3${assignments.length ? ", " + assignments.join(", ") : ""}
       where id = $1 and phase = $2 returning *`,
      [roundId, from, to, ...keys.map((k) => (set as Record<string, unknown>)[k])],
    );
    return rows[0];
  }

  /** Records one confession answer. First answer wins; nothing ties the answer to the person. */
  async recordAnswer(roundId: string, personId: string, yes: boolean, now: Date): Promise<{ yes: number; no: number } | undefined> {
    const { rows } = await this.sql.query<{ yes_count: number; no_count: number }>(
      `with p as (
         update players set answered_at = $3
         where round_id = $1 and person_id = $2 and answered_at is null
           and exists (select 1 from rounds where id = $1 and phase = 'confession')
         returning round_id
       )
       update rounds set yes_count = yes_count + $4, no_count = no_count + $5
       where id in (select round_id from p)
       returning yes_count, no_count`,
      [roundId, personId, now, yes ? 1 : 0, yes ? 0 : 1],
    );
    const r = rows[0];
    return r ? { yes: r.yes_count, no: r.no_count } : undefined;
  }

  /** Closes the confession once and freezes the totals. */
  async finalize(roundId: string, now: Date): Promise<Round | undefined> {
    const { rows } = await this.sql.query<Round>(
      `update rounds set phase = 'done', result_at = $2, result_n = yes_count + no_count, result_k = yes_count
       where id = $1 and phase = 'confession' returning *`,
      [roundId, now],
    );
    if (rows[0]) await this.sql.query(`update players set gift = null where round_id = $1`, [roundId]);
    return rows[0];
  }

  async dueRounds(realm: Realm, now: Date): Promise<{ reveal: Round[]; results: Round[]; staleLobbies: Round[] }> {
    const q = (where: string, params: unknown[]) =>
      this.sql.query<Round>(`select * from rounds where realm = $1 and ${where} order by created_at limit 50`, [realm, ...params]);
    const [reveal, results, stale] = await Promise.all([
      q(`phase = 'wrapped' and reveal_at <= $2`, [now]),
      q(`phase = 'confession' and confession_deadline <= $2`, [now]),
      q(`phase = 'lobby' and created_at <= $2`, [new Date(now.getTime() - 48 * 3600_000)]),
    ]);
    return { reveal: reveal.rows, results: results.rows, staleLobbies: stale.rows };
  }

  async logTurn(t: { at: Date; realm: Realm; direction: "in" | "out"; role: string; text: string; latencyMs?: number }): Promise<void> {
    await this.sql.query(
      `insert into turns (at, realm, direction, role, text, latency_ms) values ($1, $2, $3, $4, $5, $6)`,
      [t.at, t.realm, t.direction, t.role, t.text, t.latencyMs ?? null],
    );
  }

  /** Public aggregates for the companion page. Counts only, never names. */
  async stats(realm: Realm) {
    const { rows } = await this.sql.query<{ kind: string; phase: string; rounds: string; players: string }>(
      `select r.kind, r.phase, count(distinct r.id)::text as rounds, count(p.person_id)::text as players
       from rounds r left join players p on p.round_id = r.id
       where r.realm = $1 group by r.kind, r.phase`,
      [realm],
    );
    const { rows: people } = await this.sql.query<{ n: string }>(
      `select count(distinct p.person_id)::text as n from players p join rounds r on r.id = p.round_id
       where r.realm = $1 and r.kind = 'normal' and r.phase in ('wrapped', 'confession', 'done')`,
      [realm],
    );
    const { rows: done } = await this.sql.query<{ n: string; k: string }>(
      `select coalesce(sum(result_n), 0)::text as n, coalesce(sum(result_k), 0)::text as k
       from rounds where realm = $1 and kind = 'normal' and phase = 'done'`,
      [realm],
    );
    const count = (kind: string, phases: string[]) =>
      rows.filter((r) => r.kind === kind && phases.includes(r.phase)).reduce((a, r) => a + Number(r.rounds), 0);
    return {
      rounds_finished: count("normal", ["done"]),
      rounds_in_play: count("normal", ["wrapped", "confession"]),
      rounds_in_lobby: count("normal", ["lobby"]),
      players_with_a_gift: Number(people[0]?.n ?? 0),
      confession_answers: Number(done[0]?.n ?? 0),
      demo_rounds: count("demo", ["wrapped", "confession", "done"]),
    };
  }

  async turnsBetween(realm: Realm, since: Date, until: Date, limit = 500) {
    const { rows } = await this.sql.query<{ at: Date; direction: string; role: string; text: string; latency_ms: number | null }>(
      `select at, direction, role, text, latency_ms from turns where realm = $1 and at >= $2 and at <= $3 order by id limit $4`,
      [realm, since, until, limit],
    );
    return rows;
  }

  async recentTurns(realm: Realm, limit: number) {
    const { rows } = await this.sql.query<{ at: Date; direction: string; role: string; text: string; latency_ms: number | null }>(
      `select at, direction, role, text, latency_ms from turns where realm = $1 order by id desc limit $2`,
      [realm, limit],
    );
    return rows;
  }
}
