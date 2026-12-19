import { randomUUID } from "node:crypto";
import { CONFETTI, INVISIBLE_INK, type Effect } from "../linq/client.js";
import { inboundLogText, redact, type Sensitive } from "../privacy/redact.js";
import type { Person, Player, Realm, Round, Store } from "../store/store.js";
import { generateCode } from "./codes.js";
import { parseCommand, MAX_GIFT, type Command } from "./commands.js";
import * as copy from "./copy.js";
import { estimate } from "./estimator.js";

// The Peekless round engine. Pure game logic over the store: it decides what
// to say and to whom; the caller (webhook, web tester, simulator) delivers.
//
// Phases: lobby → wrapped (gifts out under ink) → confession (dice) → done.
// Reveal and results happen lazily: every call runs tick() first, so a round
// moves on as soon as anyone texts or loads a page after its deadline.

export const MIN_PLAYERS = 3;
const MIN_CONFESSION_MIN = 10;
const MAX_CONFESSION_MIN = 12 * 60;

export type Role = "host" | "player" | "visitor";
export type OutKind =
  | "reply"
  | "invite"
  | "notify"
  | "teaser"
  | "gift"
  | "sealed"
  | "confession"
  | "unwrap"
  | "result"
  | "optout";

export interface Outgoing {
  personId: string;
  chatId: string;
  text: string;
  effect?: Effect;
  overrideOptout?: boolean;
  kind: OutKind;
  role: Role;
  /** Linq idempotency key: deterministic, so a retry never double-sends. */
  key: string;
  /** Redacted copy for the public turn mirror and logs. */
  log: string;
}

export interface EngineDeps {
  store: Store;
  realm: Realm;
  now: Date;
  botNumber?: string;
}

export interface Incoming {
  personId: string; // hashed id (live) or sim id; never a raw handle
  chatId: string;
  service: string;
  text: string;
}

export interface Handled {
  command: Command["type"];
  role: Role;
  inboundLog: string;
  replies: Outgoing[]; // to the sender
  fanout: Outgoing[]; // to everyone else (and timed round events)
}

interface Draft {
  to: Person;
  text: string;
  kind: OutKind;
  role: Role;
  key?: string;
  effect?: Effect;
  overrideOptout?: boolean;
}

const minutes = (n: number) => n * 60_000;

function sensitiveOf(players: Player[]): Sensitive {
  return {
    names: players.map((p) => p.name),
    gifts: players.map((p) => p.gift).filter((g): g is string => !!g),
  };
}

function logFor(d: Draft, sens: Sensitive): string {
  if (d.kind === "gift") return "[gift under invisible ink]";
  if (d.kind === "unwrap") return "🎁 Unwrapped! Your gift: [gift]";
  return redact(d.text, sens);
}

function finish(drafts: Draft[], sens: Sensitive, keyPrefix: string): Outgoing[] {
  const out: Outgoing[] = [];
  drafts.forEach((d, i) => {
    if (!d.to.chat_id) return; // never message someone who hasn't texted us
    if (d.to.opted_out && !d.overrideOptout) return;
    out.push({
      personId: d.to.id,
      chatId: d.to.chat_id,
      text: d.text,
      ...(d.effect ? { effect: d.effect } : {}),
      ...(d.overrideOptout ? { overrideOptout: true } : {}),
      kind: d.kind,
      role: d.role,
      key: d.key ?? `${keyPrefix}:${i}`,
      log: logFor(d, sens),
    });
  });
  return out;
}

async function peopleFor(store: Store, round: Round, players: Player[]) {
  const people = await store.getPeople([round.host_id, ...players.map((p) => p.person_id)]);
  return { host: people.get(round.host_id), people };
}

function eligible(players: Player[], people: Map<string, Person>): Player[] {
  return players.filter((p) => people.get(p.person_id)?.opted_out !== true);
}

// ---------------------------------------------------------------- timed events

async function revealRound(deps: EngineDeps, round: Round): Promise<Outgoing[]> {
  const { store, now } = deps;
  const confessionMin = Math.min(MAX_CONFESSION_MIN, Math.max(MIN_CONFESSION_MIN, round.duration_minutes));
  const won = await store.transition(round.id, "wrapped", "confession", {
    confession_at: now,
    confession_deadline: new Date(now.getTime() + minutes(confessionMin)),
  });
  if (!won) return []; // someone else already revealed it
  const players = await store.listPlayers(round.id);
  const { host, people } = await peopleFor(store, round, players);
  const drafts: Draft[] = [];
  for (const p of eligible(players, people)) {
    const to = people.get(p.person_id);
    if (!to) continue;
    drafts.push({ to, text: copy.DICE_RULES, kind: "confession", role: "player", key: `${round.id}:confession:${p.person_id}` });
    if (p.gift) {
      drafts.push({ to, text: copy.unwrapped(p.gift), kind: "unwrap", role: "player", effect: CONFETTI, key: `${round.id}:unwrap:${p.person_id}` });
    }
  }
  if (host) {
    drafts.push({ to: host, text: copy.revealHost(round.code, eligible(players, people).length), kind: "notify", role: "host", key: `${round.id}:reveal-host` });
  }
  return finish(drafts, sensitiveOf(players), `${round.id}:reveal`);
}

async function finishRound(deps: EngineDeps, round: Round): Promise<Outgoing[]> {
  const { store, now } = deps;
  const players = await store.listPlayers(round.id);
  const done = await store.finalize(round.id, now);
  if (!done) return [];
  const n = done.result_n ?? 0;
  const k = done.result_k ?? 0;
  const e = estimate(k, n);
  const { host, people } = await peopleFor(store, round, players);
  const total = done.player_count ?? players.length;
  const drafts: Draft[] = [];
  for (const p of eligible(players, people)) {
    const to = people.get(p.person_id);
    if (to) drafts.push({ to, text: `${copy.resultText(e, n, total)}\nText NEW to host your own round.`, kind: "result", role: "player", key: `${round.id}:result:${p.person_id}` });
  }
  if (host) {
    drafts.push({ to: host, text: `${copy.resultText(e, n, total, true)}\nRound ${round.code} is closed. Text NEW to host another.`, kind: "result", role: "host", key: `${round.id}:result-host` });
  }
  return finish(drafts, sensitiveOf(players), `${round.id}:result`);
}

/** Moves every due round forward. Safe to call often and concurrently. */
export async function tick(deps: EngineDeps): Promise<Outgoing[]> {
  const due = await deps.store.dueRounds(deps.realm, deps.now);
  const out: Outgoing[] = [];
  for (const r of due.reveal) out.push(...(await revealRound(deps, r)));
  for (const r of due.results) out.push(...(await finishRound(deps, r)));
  for (const r of due.staleLobbies) await deps.store.transition(r.id, "lobby", "expired");
  return out;
}

// ---------------------------------------------------------------- commands

function resolveGift(raw: string, players: Player[]): { player?: Player; target: string; text: string } {
  const byTarget = (target: string) => {
    const seat = target.match(/^#?(\d{1,2})$/);
    if (seat) return players.find((p) => p.seat === Number(seat[1]));
    return players.find((p) => p.name.toLowerCase() === target.toLowerCase());
  };
  const colon = raw.indexOf(":");
  if (colon > 0) {
    const target = raw.slice(0, colon).trim();
    return { player: byTarget(target), target, text: raw.slice(colon + 1).trim() };
  }
  const first = raw.split(/\s+/)[0] ?? "";
  if (/^#?\d{1,2}$/.test(first)) return { player: byTarget(first), target: first, text: raw.slice(first.length).trim() };
  const lower = raw.toLowerCase();
  const byPrefix = [...players]
    .sort((a, b) => b.name.length - a.name.length)
    .find((p) => lower.startsWith(p.name.toLowerCase() + " "));
  if (byPrefix) return { player: byPrefix, target: byPrefix.name, text: raw.slice(byPrefix.name.length).trim() };
  return { target: first, text: raw.slice(first.length).trim() };
}

function uniqueName(wanted: string | undefined, seatHint: number, players: Player[], selfId?: string): string {
  const base = wanted ?? `Player ${seatHint}`;
  const taken = new Set(players.filter((p) => p.person_id !== selfId).map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; i < 50; i++) {
    const candidate = `${base} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} ${seatHint}`;
}

function statusText(round: Round, role: Role, players: Player[], me: Player | undefined, now: Date): string {
  const left = round.reveal_at ? copy.fmtLeft(round.reveal_at.getTime() - now.getTime()) : "";
  const answered = players.filter((p) => p.answered_at).length;
  if (role === "host") {
    if (round.phase === "lobby") {
      if (players.length === 0) return `${round.code}: waiting for players. Forward the invite so people can JOIN.`;
      const list = players.map((p) => `${p.name}${p.gift ? " ✓" : " (no gift yet)"}`).join(", ");
      return `${round.code}: ${players.length} player${players.length === 1 ? "" : "s"}: ${list}. SEND when everyone has a gift.`;
    }
    if (round.phase === "wrapped") return `${round.code}: gifts are out under ink. Reveal in ${left}. ${players.length} players. REVEAL NOW to skip ahead.`;
    return `${round.code}: confession open, ${answered} of ${players.length} answered. Results when all are in, or text RESULT.`;
  }
  if (round.phase === "lobby") return `You're in ${round.code} as ${me?.name}. Waiting for the host to send the gifts (${players.length} players so far).`;
  if (round.phase === "wrapped") {
    return me?.wrap === "sealed"
      ? `Your gift is sealed until reveal, in ${left}.`
      : `Your gift is under the ink 🤫 Reveal in ${left}. Peek if you dare.`;
  }
  if (me?.answered_at) return `Your answer is in. ${answered} of ${players.length} have answered.`;
  return copy.DICE_RULES;
}

async function handle(deps: EngineDeps, me: Person, cmd: Command, active: { round: Round; role: "host" | "player" } | undefined): Promise<{ replies: Draft[]; fanout: Outgoing[]; roundId?: string }> {
  const { store, realm, now } = deps;
  const role: Role = active?.role ?? "visitor";
  const r = (text: string, extra: Partial<Draft> = {}): Draft => ({ to: me, text, kind: "reply", role, ...extra });
  const say = (text: string) => ({ replies: [r(text)], fanout: [] as Outgoing[], roundId: active?.round.id });
  const round = active?.round;
  const players = round ? await store.listPlayers(round.id) : [];
  const mine = players.find((p) => p.person_id === me.id);

  switch (cmd.type) {
    case "stop": {
      const replies = [r("You're unsubscribed from Peekless. Text START any time to come back.", { kind: "optout", overrideOptout: true })];
      const fanout: Outgoing[] = [];
      if (round && round.phase === "lobby" && active?.role === "player" && mine) {
        await store.removePlayer(round.id, me.id);
        const host = (await store.getPeople([round.host_id])).get(round.host_id);
        if (host) fanout.push(...finish([{ to: host, text: `${mine.name} left ${round.code}.`, kind: "notify", role: "host" }], sensitiveOf(players), `${round.id}:left:${me.id}`));
      }
      if (round && round.phase === "lobby" && active?.role === "host") {
        await store.transition(round.id, "lobby", "expired");
        const people = await store.getPeople(players.map((p) => p.person_id));
        const drafts = players.flatMap((p) => {
          const to = people.get(p.person_id);
          return to ? [{ to, text: `The host closed ${round.code} before the gifts went out. Text NEW to host your own round.`, kind: "notify" as const, role: "player" as const, key: `${round.id}:closed:${p.person_id}` }] : [];
        });
        fanout.push(...finish(drafts, sensitiveOf(players), `${round.id}:closed`));
      }
      return { replies, fanout, roundId: round?.id };
    }

    case "start":
    case "help": {
      if (!round) return say(copy.MENU);
      const status = statusText(round, role, players, mine, now);
      const extra =
        role === "host" && round.phase === "lobby"
          ? "\nCommands: GIFT <name>: <gift> · STATUS · SEND"
          : role === "host" && round.phase === "wrapped"
            ? "\nCommands: STATUS · REVEAL NOW"
            : role === "host"
              ? "\nCommands: STATUS · RESULT"
              : role === "player" && round.phase === "lobby"
                ? "\nCommands: NAME <your name> · STATUS"
                : "";
      return say(status + extra);
    }

    case "status":
      return say(round ? statusText(round, role, players, mine, now) : "You're not in a round. Text NEW to host one, or JOIN PEEK-XXXX to play.");

    case "new": {
      if (round) return say(`You're already in ${round.code} as ${role}. Finish that round first (STATUS to see where it is).`);
      let created: Round | undefined;
      for (let i = 0; i < 8 && !created; i++) {
        created = await store.createRound({ code: generateCode(), realm, hostId: me.id, minutes: cmd.minutes, now });
      }
      if (!created) return say("Sorry, I couldn't open a round just now. Try NEW again.");
      return {
        replies: [r(copy.roundOpened(created.code, cmd.minutes), { role: "host" }), r(copy.invite(created.code, deps.botNumber), { kind: "invite", role: "host" })],
        fanout: [],
        roundId: created.id,
      };
    }

    case "join": {
      const target = await store.roundByCode(cmd.code, realm);
      if (!target || target.phase === "expired") return say(`I can't find round ${cmd.code}. Check the code with your host.`);
      if (target.host_id === me.id) return say(`You're the host of ${target.code}. Hosts write the gifts, so they sit out the confession.`);
      if (round && round.id === target.id) return say(`You're already in ${target.code} as ${mine?.name}.`);
      if (round) return say(`You're already in ${round.code}. Finish that round first.`);
      if (target.phase !== "lobby") return say(`Sorry, ${target.code} already sent its gifts, so it's closed to new players. Ask your host to start a new round.`);
      const current = await store.listPlayers(target.id);
      const name = uniqueName(cmd.name, current.length + 1, current);
      const wrap = me.service === "iMessage" ? "ink" : "sealed";
      const seat = await store.addPlayer({ roundId: target.id, personId: me.id, name, wrap, now });
      if (seat === undefined) {
        const fresh = await store.getRound(target.id);
        return say(fresh?.phase !== "lobby" ? `Sorry, ${target.code} just sent its gifts, so it's closed to new players.` : `${target.code} is full.`);
      }
      const after = await store.listPlayers(target.id);
      const host = (await store.getPeople([target.host_id])).get(target.host_id);
      const fanout = host ? finish([{ to: host, text: copy.hostJoined(target.code, name, after.length, wrap), kind: "notify", role: "host", key: `${target.id}:joined:${me.id}` }], sensitiveOf(after), `${target.id}:joined`) : [];
      return { replies: [r(copy.joined(target.code, name, wrap, !!cmd.name), { role: "player" })], fanout, roundId: target.id };
    }

    case "name": {
      if (!round || role !== "player") return say("Join a round first: JOIN PEEK-XXXX and your name.");
      if (round.phase !== "lobby") return say("Names lock once the gifts are sent.");
      const name = uniqueName(cmd.name, mine?.seat ?? 0, players, me.id);
      const old = mine?.name ?? "";
      await store.renamePlayer(round.id, me.id, name);
      const host = (await store.getPeople([round.host_id])).get(round.host_id);
      const sens = sensitiveOf([...players, { ...mine!, name }]);
      const fanout = host ? finish([{ to: host, text: `${old} is now ${name}.`, kind: "notify", role: "host" }], sens, `${round.id}:rename:${me.id}:${now.getTime()}`) : [];
      return { replies: [r(`You're now ${name} in ${round.code}.`)], fanout, roundId: round.id };
    }

    case "gift": {
      if (!round) return say("Only a round's host sends gifts. Text NEW to host one.");
      if (role !== "host") return say("Only the host sends gifts. Yours is on its way 🎁");
      if (round.phase !== "lobby") return say("The gifts are already out, so they can't be changed now.");
      if (players.length === 0) return say(`Nobody has joined ${round.code} yet. Forward the invite first.`);
      const { player, target, text } = resolveGift(cmd.raw, players);
      const list = players.map((p) => `${p.seat}. ${p.name}`).join(", ");
      if (!player) return say(`No player called "${target}" in ${round.code}. Players: ${list}`);
      if (!text) return say(`Add the gift after a colon: GIFT ${player.name}: your present is in the blue tin`);
      if (text.length > MAX_GIFT) return say(`Keep a gift under ${MAX_GIFT} characters (that one is ${text.length}).`);
      const replaced = !!player.gift;
      await store.setGift(round.id, player.person_id, text);
      const after = await store.listPlayers(round.id);
      const missing = after.filter((p) => !p.gift).map((p) => p.name);
      return say(copy.giftProgress(player.name, replaced, after.length - missing.length, after.length, missing));
    }

    case "send": {
      if (!round || role !== "host") return say("Only the host can send the gifts.");
      if (round.phase !== "lobby") return say("The gifts are already out.");
      if (players.length < MIN_PLAYERS) {
        return say(`You need at least ${MIN_PLAYERS} players for an anonymous confession (you have ${players.length}). Forward the invite to more people.`);
      }
      const missing = players.filter((p) => !p.gift).map((p) => p.name);
      if (missing.length) return say(`Still missing gifts for: ${missing.join(", ")}. GIFT ${missing[0]}: …`);
      const won = await store.transition(round.id, "lobby", "wrapped", {
        wrapped_at: now,
        reveal_at: new Date(now.getTime() + minutes(round.duration_minutes)),
        player_count: players.length,
      });
      if (!won) return say("The gifts are already out.");
      let wrapped = await store.listPlayers(round.id);
      const fanout: Outgoing[] = [];
      // Someone joined in the instant before SEND: they have no gift, so they sit this one out.
      for (const late of wrapped.filter((p) => !p.gift)) {
        await store.removePlayer(round.id, late.person_id);
        const to = (await store.getPeople([late.person_id])).get(late.person_id);
        if (to) fanout.push(...finish([{ to, text: `Sorry, the gifts for ${round.code} went out just before you joined. Ask your host for the next round.`, kind: "notify", role: "player" }], sensitiveOf(wrapped), `${round.id}:late:${late.person_id}`));
      }
      wrapped = wrapped.filter((p) => p.gift);
      const people = await store.getPeople(wrapped.map((p) => p.person_id));
      const drafts: Draft[] = [];
      for (const p of wrapped) {
        const to = people.get(p.person_id);
        if (!to) continue;
        if (p.wrap === "ink") {
          drafts.push({ to, text: copy.teaser(round.duration_minutes), kind: "teaser", role: "player", key: `${round.id}:teaser:${p.person_id}` });
          drafts.push({ to, text: `🎁 ${p.gift}`, kind: "gift", role: "player", effect: INVISIBLE_INK, key: `${round.id}:gift:${p.person_id}` });
        } else {
          drafts.push({ to, text: copy.sealed(round.duration_minutes), kind: "sealed", role: "player", key: `${round.id}:sealed:${p.person_id}` });
        }
      }
      fanout.push(...finish(drafts, sensitiveOf(wrapped), `${round.id}:send`));
      const sealedNames = wrapped.filter((p) => p.wrap === "sealed").map((p) => p.name);
      return { replies: [r(copy.sentToHost(wrapped.length, round.duration_minutes, sealedNames))], fanout, roundId: round.id };
    }

    case "reveal_now": {
      if (!round || role !== "host") return say(round ? "Only the host can reveal early. Hang tight 🤫" : "You're not hosting a round.");
      if (round.phase === "lobby") return say("Send the gifts first (SEND), then you can reveal.");
      if (round.phase === "confession") return say("The confession is already open.");
      const fanout = await revealRound(deps, round);
      const hostMsg = fanout.filter((o) => o.personId === me.id);
      const others = fanout.filter((o) => o.personId !== me.id);
      return { replies: hostMsg.length ? [] : [r("Revealing now 🎲")], fanout: [...hostMsg, ...others], roundId: round.id };
    }

    case "result": {
      if (!round || role !== "host") return say(round ? "Only the host can close the confession early." : "You're not hosting a round.");
      if (round.phase !== "confession") return say(round.phase === "wrapped" ? "No confession yet. REVEAL NOW opens it." : "Send the gifts first (SEND).");
      const answered = round.yes_count + round.no_count;
      if (answered < 3 && !cmd.force) {
        return say(`Only ${answered} of ${players.length} have answered. An anonymous estimate needs at least 3. Text RESULT ANYWAY to close without a number.`);
      }
      return { replies: [], fanout: await finishRound(deps, round), roundId: round.id };
    }

    case "answer": {
      if (!round) return say("You're not in a round right now. Text START to see how Peekless works.");
      if (role === "host") return say("Hosts sit out the confession. You'll get the result.");
      if (round.phase === "lobby") return say("The game hasn't started yet. Wait for your gift 🎁");
      if (round.phase === "wrapped") {
        const left = round.reveal_at ? copy.fmtLeft(round.reveal_at.getTime() - now.getTime()) : "soon";
        return say(`No confession yet 🤫 It opens at reveal, in ${left}.`);
      }
      const counts = await store.recordAnswer(round.id, me.id, cmd.answer === "YES", now);
      if (!counts) return say("You already answered. Your first answer stands.");
      const fresh = await store.listPlayers(round.id);
      const people = await store.getPeople(fresh.map((p) => p.person_id));
      const waiting = eligible(fresh, people).filter((p) => !p.answered_at);
      const fanout = waiting.length === 0 ? await finishRound(deps, round) : [];
      const ack = "Locked in 🎲 Your answer can't reveal you. Results when everyone's in.";
      return { replies: [r(ack)], fanout, roundId: round.id };
    }

    case "invalid": {
      const help: Record<string, string> = {
        NEW: "Try NEW for a 24h round, or NEW 30m / NEW 2h (2 minutes to 48 hours).",
        JOIN: "That code doesn't look right. Codes look like PEEK-7K2Q: text JOIN PEEK-7K2Q and your name.",
        NAME: "Text NAME and your name, like NAME Ada.",
        GIFT: "Write it like this: GIFT Ada: your present is in the blue tin",
      };
      return say(help[cmd.command] ?? "I didn't catch that. Text HELP for the commands.");
    }

    case "unknown":
    default: {
      if (round?.phase === "wrapped" && role === "player") return say("🤫 Your gift is waiting. STATUS for time left, HELP for commands.");
      if (round?.phase === "confession" && role === "player" && !mine?.answered_at) return say("Reply YES or NO by the dice rule. STATUS shows the rule again.");
      return say(round ? "I didn't catch that. Text HELP for the commands." : copy.MENU);
    }
  }
}

/** Handles one inbound text. `eventKey` (the webhook event id) seeds reply idempotency keys. */
export async function handleInbound(deps: EngineDeps, msg: Incoming, eventKey: string = randomUUID()): Promise<Handled> {
  const { store, realm, now } = deps;
  const cmd = parseCommand(msg.text);
  const me = await store.upsertPerson({ id: msg.personId, realm, chatId: msg.chatId, service: msg.service, now, optedOut: cmd.type === "stop" });
  const timed = await tick(deps);
  const active = await store.activeRoundFor(me.id, realm);
  const before = active ? await store.listPlayers(active.round.id) : [];
  const result = await handle(deps, me, cmd, active);
  const touched = result.roundId ? await store.listPlayers(result.roundId) : [];
  const sens: Sensitive = sensitiveOf([...before, ...touched]);
  const after = await store.activeRoundFor(me.id, realm);
  const role: Role = active?.role ?? after?.role ?? "visitor";
  return {
    command: cmd.type,
    role,
    inboundLog: inboundLogText(cmd, msg.text, sens),
    replies: finish(result.replies, sens, `${eventKey}:r`),
    fanout: [...timed, ...result.fanout],
  };
}
