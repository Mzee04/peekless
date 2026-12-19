import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DICE_RULE_LINE, DICE_RULES, demoConfession } from "../src/game/copy.js";
import { handleInbound, tick, type Outgoing } from "../src/game/engine.js";
import { createMemorySql } from "../src/store/pglite.js";
import type { Sql } from "../src/store/sql.js";
import { Store } from "../src/store/store.js";

const BOT = "+14045630924";
let sql: Sql;

beforeAll(async () => {
  sql = await createMemorySql();
});
beforeEach(async () => {
  await sql.query("truncate players, rounds, people, events, turns");
});

function harness(start = "2026-12-19T09:00:00Z") {
  const store = new Store(sql);
  let now = new Date(start);
  const all: Outgoing[] = [];
  const logs: string[] = [];
  const spoke = new Set<string>(); // chat ids that have texted us
  const deps = () => ({ store, realm: "sim" as const, now, botNumber: BOT });

  const record = (outs: Outgoing[]) => {
    for (const o of outs) {
      expect(spoke.has(o.chatId), `sent to a chat that never texted first: ${o.chatId}`).toBe(true);
      all.push(o);
      logs.push(o.log);
    }
    return outs;
  };

  return {
    store,
    all,
    logs,
    get now() {
      return now;
    },
    async say(who: string, text: string, service = "iMessage") {
      spoke.add(`chat-${who}`);
      const h = await handleInbound(deps(), { personId: who, chatId: `chat-${who}`, service, text });
      logs.push(h.inboundLog);
      record(h.replies);
      record(h.fanout);
      return { ...h, texts: [...h.replies, ...h.fanout].filter((o) => o.personId === who).map((o) => o.text) };
    },
    async advance(min: number) {
      now = new Date(now.getTime() + min * 60_000);
      return record(await tick(deps()));
    },
    to(who: string) {
      return all.filter((o) => o.personId === who);
    },
    lastTo(who: string) {
      return all.filter((o) => o.personId === who).at(-1)?.text ?? "";
    },
  };
}

type H = ReturnType<typeof harness>;

async function openRound(h: H, players: string[], opts: { duration?: string; services?: Record<string, string> } = {}) {
  const opened = await h.say("host", opts.duration ? `NEW ${opts.duration}` : "NEW");
  const code = opened.texts[0]!.match(/PEEK-[A-Z0-9]{4}/)![0];
  for (const p of players) await h.say(p, `JOIN ${code} ${p}`, opts.services?.[p] ?? "iMessage");
  return code;
}

async function giftAll(h: H, players: string[]) {
  for (const p of players) await h.say("host", `GIFT ${p}: secret gift for ${p}`);
}

describe("happy path: host + 4 players, 24h round", () => {
  it("runs START → NEW → JOIN → GIFT → SEND → lazy reveal → dice → result", async () => {
    const h = harness();
    const ps = ["Ada", "Ben", "Chi", "Dee"];

    const start = await h.say("host", "START");
    expect(start.texts[0]).toContain("Peekless");

    const opened = await h.say("host", "NEW");
    expect(opened.replies).toHaveLength(2);
    const code = opened.texts[0]!.match(/PEEK-[A-Z0-9]{4}/)![0];
    expect(opened.texts[0]).toContain("24h");
    expect(opened.texts[1]).toBe(`Join my Peekless round 🎁 Text JOIN ${code} and your name to ${BOT}`);

    for (const p of ps) {
      const j = await h.say(p, `JOIN ${code} ${p}`);
      expect(j.texts[0]).toContain(`You're in Round ${code} as ${p}.`);
      expect(j.texts[0]).toContain("invisible ink");
      expect(h.lastTo("host")).toContain(`${p} joined ${code}`);
    }

    await h.say("host", "GIFT Ada: look in the blue tin");
    expect(h.lastTo("host")).toContain("Still missing: Ben, Chi, Dee");
    await h.say("host", "GIFT Ben: under the stairs");
    await h.say("host", "GIFT Chi: check the freezer");
    const g = await h.say("host", "GIFT Dee: behind the TV");
    expect(g.texts[0]).toContain("Everyone has a gift");

    const sent = await h.say("host", "SEND");
    expect(sent.texts[0]).toContain("Sent! 4 gifts are out under invisible ink");
    for (const p of ps) {
      const msgs = h.to(p).slice(-2);
      expect(msgs[0]!.kind).toBe("teaser");
      expect(msgs[0]!.effect).toBeUndefined();
      expect(msgs[1]!.kind).toBe("gift");
      expect(msgs[1]!.effect).toEqual({ type: "bubble", name: "invisible" });
      expect(msgs[1]!.chatId).toBe(`chat-${p}`);
    }
    expect(h.to("Ada").at(-1)!.text).toBe("🎁 look in the blue tin");

    // Lazy reveal: nothing just before the deadline, everything at it, once.
    expect(await h.advance(24 * 60 - 1)).toHaveLength(0);
    const reveal = await h.advance(1);
    for (const p of ps) {
      const mine = reveal.filter((o) => o.personId === p);
      expect(mine.map((o) => o.kind)).toEqual(["confession", "unwrap"]);
      expect(mine[0]!.text).toBe(DICE_RULES);
      expect(mine[1]!.effect).toEqual({ type: "screen", name: "confetti" });
    }
    expect(h.to("Ada").at(-1)!.text).toBe(
      "🎁 Unwrapped! Your gift: look in the blue tin\n👉 Next: reply YES or NO by the dice rule above. The group result comes once everyone has answered.",
    );
    expect(reveal.some((o) => o.personId === "host" && o.text.includes("Reveal time"))).toBe(true);
    expect(await h.advance(5)).toHaveLength(0);

    await h.say("Ada", "YES");
    await h.say("Ben", "no");
    await h.say("Chi", "Y");
    const last = await h.say("Dee", "NO");
    // k=2, n=4 → p̂ = 3·(2/4) − 1 = 0.5 → best guess "about 2"; 4 answers lead with the range.
    for (const who of ps) {
      expect(h.lastTo(who)).toContain("The dice say anywhere from 0 to 4 of 4 peeked. Nobody knows who. Did you?\n(Best guess: about 2.");
    }
    expect(h.lastTo("host")).toContain("The dice say anywhere from 0 to 4 of 4 peeked. Nobody knows who.\n(Best guess: about 2.");
    expect(h.lastTo("host")).not.toContain("Did you?"); // the host didn't play
    // Dee's own result goes out with Dee's reply; the other 4 fan out.
    expect(last.replies.map((o) => o.kind)).toEqual(["reply", "result"]);
    expect(last.fanout.filter((o) => o.kind === "result")).toHaveLength(4);

    // Gifts are wiped once the round is done; only totals remain.
    const { rows } = await sql.query<{ gift: string | null }>("select gift from players");
    expect(rows.every((r) => r.gift === null)).toBe(true);
    const { rows: rr } = await sql.query<{ phase: string; result_n: number; result_k: number }>("select phase, result_n, result_k from rounds");
    expect(rr[0]).toEqual({ phase: "done", result_n: 4, result_k: 2 });

    // Every fan-out idempotency key is unique.
    const keys = h.all.filter((o) => o.kind !== "reply").map((o) => o.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("rules and edge cases", () => {
  it("refuses a late join after the gifts are sent", async () => {
    const h = harness();
    const code = await openRound(h, ["Ada", "Ben", "Chi"]);
    await giftAll(h, ["Ada", "Ben", "Chi"]);
    await h.say("host", "SEND");
    const late = await h.say("Eve", `JOIN ${code} Eve`);
    expect(late.texts[0]).toContain("already sent its gifts");
  });

  it("replaces a duplicate gift and says so", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben", "Chi"]);
    await h.say("host", "GIFT Ada: first idea");
    const again = await h.say("host", "GIFT Ada: better idea");
    expect(again.texts[0]).toContain("Replaced Ada's gift");
    await h.say("host", "GIFT Ben: x");
    await h.say("host", "GIFT Chi: y");
    await h.say("host", "SEND");
    expect(h.to("Ada").at(-1)!.text).toBe("🎁 better idea");
  });

  it("keeps the first YES/NO and ignores a second one", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben", "Chi"], { duration: "10m" });
    await giftAll(h, ["Ada", "Ben", "Chi"]);
    await h.say("host", "SEND");
    await h.advance(10);
    await h.say("Ada", "YES");
    const second = await h.say("Ada", "NO");
    expect(second.texts[0]).toBe("You already answered. Your first answer stands.");
    const { rows } = await sql.query<{ yes_count: number; no_count: number }>("select yes_count, no_count from rounds");
    expect(rows[0]).toEqual({ yes_count: 1, no_count: 0 });
  });

  it("STOP opts a player out: one courtesy reply, then silence, and the result doesn't wait for them", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben", "Chi", "Dee"], { duration: "10m" });
    await giftAll(h, ["Ada", "Ben", "Chi", "Dee"]);
    await h.say("host", "SEND");
    const stop = await h.say("Dee", "STOP");
    expect(stop.replies[0]).toMatchObject({ kind: "optout", overrideOptout: true });
    const before = h.to("Dee").length;
    await h.advance(10);
    expect(h.to("Dee").length).toBe(before); // no confession, no unwrap
    await h.say("Ada", "YES");
    await h.say("Ben", "NO");
    await h.say("Chi", "NO");
    // 4 got gifts, Dee opted out, 3 answered: k=1, n=3 → p̂ = 0
    expect(h.lastTo("host")).toContain("anywhere from 0 to 3 of the 3 who answered peeked");
    expect(h.to("Dee").length).toBe(before);
  });

  it("a player who STOPs in the lobby leaves the round and the host is told", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben"]);
    await h.say("Ben", "stop");
    expect(h.lastTo("host")).toBe(`Ben left ${h.lastTo("host").match(/PEEK-[A-Z0-9]{4}/)![0]}.`);
    const status = await h.say("host", "STATUS");
    expect(status.texts[0]).toContain("1 player: Ada");
  });

  it("answers unknown commands with help, in context", async () => {
    const h = harness();
    expect((await h.say("zed", "what is this")).texts[0]).toContain("Peekless");
    await openRound(h, ["Ada", "Ben", "Chi"], { duration: "10m" });
    expect((await h.say("host", "blah")).texts[0]).toContain("HELP");
    await giftAll(h, ["Ada", "Ben", "Chi"]);
    await h.say("host", "SEND");
    expect((await h.say("Ada", "I totally peeked")).texts[0]).toContain("Your gift is waiting");
  });

  it("a 10-minute demo round reveals after 10 minutes", async () => {
    const h = harness();
    const opened = await openRound(h, ["Ada", "Ben", "Chi"], { duration: "10m" });
    expect(opened).toMatch(/PEEK-/);
    await giftAll(h, ["Ada", "Ben", "Chi"]);
    const sent = await h.say("host", "SEND");
    expect(sent.texts[0]).toContain("Reveal in 10 min");
    expect(await h.advance(9)).toHaveLength(0);
    expect((await h.advance(1)).filter((o) => o.kind === "confession")).toHaveLength(3);
  });

  it("REVEAL NOW works for the host only", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben", "Chi"]);
    await giftAll(h, ["Ada", "Ben", "Chi"]);
    await h.say("host", "SEND");
    expect((await h.say("Ada", "REVEAL NOW")).texts[0]).toContain("Only the host");
    const r = await h.say("host", "REVEAL NOW");
    expect(r.fanout.filter((o) => o.kind === "confession")).toHaveLength(3);
    expect(r.texts.join(" ")).toContain("Reveal time");
    expect((await h.say("host", "REVEAL NOW")).texts[0]).toContain("already open");
  });

  it("RESULT with fewer than 3 answers needs RESULT ANYWAY and then shows no number", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben", "Chi"]);
    await giftAll(h, ["Ada", "Ben", "Chi"]);
    await h.say("host", "SEND");
    await h.say("host", "REVEAL NOW");
    await h.say("Ada", "YES");
    await h.say("Ben", "NO");
    expect((await h.say("host", "RESULT")).texts[0]).toContain("RESULT ANYWAY");
    await h.say("host", "RESULT ANYWAY");
    expect(h.lastTo("Ada")).toContain("not enough answers for an anonymous estimate");
    expect(h.lastTo("Ada")).not.toMatch(/about \d+ of/);
  });

  it("the confession closes by itself at its deadline", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben", "Chi", "Dee"]);
    await giftAll(h, ["Ada", "Ben", "Chi", "Dee"]);
    await h.say("host", "SEND");
    await h.advance(24 * 60);
    await h.say("Ada", "NO");
    await h.say("Ben", "NO");
    await h.say("Chi", "NO");
    expect(await h.advance(12 * 60 - 1)).toHaveLength(0);
    const closing = await h.advance(1);
    expect(closing.filter((o) => o.kind === "result")).toHaveLength(5);
    expect(h.lastTo("Ada")).toContain("anywhere from 0 to 3 of the 3 who answered peeked");
  });

  it("SEND needs at least 3 players and a gift for each", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben"]);
    expect((await h.say("host", "SEND")).texts[0]).toContain("at least 3 players");
    const code = (await h.say("host", "STATUS")).texts[0]!.match(/PEEK-[A-Z0-9]{4}/)![0];
    await h.say("Chi", `JOIN ${code} Chi`);
    await h.say("host", "GIFT Ada: a");
    expect((await h.say("host", "SEND")).texts[0]).toBe("Still missing gifts for: Ben, Chi. GIFT Ben: …");
  });

  it("a non-iMessage player gets a sealed gift: no ink, and no gift text before reveal", async () => {
    const h = harness();
    await openRound(h, ["Ada", "Ben", "Sam"], { duration: "10m", services: { Sam: "SMS" } });
    expect(h.to("Sam")[0]!.text).toContain("isn't on iMessage");
    expect(h.lastTo("host")).toContain("Sam isn't on iMessage");
    await giftAll(h, ["Ada", "Ben", "Sam"]);
    const sent = await h.say("host", "SEND");
    expect(sent.texts[0]).toContain("sealed until reveal: Sam");
    const samBefore = h.to("Sam");
    expect(samBefore.some((o) => o.text.includes("secret gift for Sam"))).toBe(false);
    expect(samBefore.every((o) => !o.effect)).toBe(true);
    await h.advance(10);
    expect(h.lastTo("Sam")).toMatch(/^🎁 Unwrapped! Your gift: secret gift for Sam\n👉 Next: /);
  });

  it("hosts can't join their own round, and nobody can be in two rounds at once", async () => {
    const h = harness();
    const code = await openRound(h, ["Ada"]);
    expect((await h.say("host", `JOIN ${code}`)).texts[0]).toContain("You're the host");
    expect((await h.say("host", "NEW")).texts[0]).toContain("already in");
    expect((await h.say("Ada", "NEW")).texts[0]).toContain("already in");
    expect((await h.say("Ada", `JOIN ${code}`)).texts[0]).toContain("already in");
    expect((await h.say("Bob", "JOIN PEEK-ZZZZ")).texts[0]).toContain("can't find round");
  });

  it("dedupes names and lets the host gift by seat number or by name without a colon", async () => {
    const h = harness();
    const code = await openRound(h, ["Ada"]);
    const second = await h.say("Ada2", `JOIN ${code} Ada`);
    expect(second.texts[0]).toContain("as Ada 2.");
    await h.say("p3", `JOIN ${code}`);
    expect(h.to("p3")[0]!.text).toContain("as Player 3.");
    expect(h.to("p3")[0]!.text).toContain("Text NAME");
    await h.say("p3", "NAME Chidi");
    expect(h.lastTo("host")).toBe("Player 3 is now Chidi.");
    await h.say("host", "GIFT 2: by seat");
    await h.say("host", "GIFT Chidi look under the bed");
    const s = await h.say("host", "GIFT Ada: by name");
    expect(s.texts[0]).toContain("Everyone has a gift");
    await h.say("host", "SEND");
    expect(h.to("Ada2").at(-1)!.text).toBe("🎁 by seat");
    expect(h.to("p3").at(-1)!.text).toBe("🎁 look under the bed");
    expect((await h.say("host", "GIFT Zed: x")).texts[0]).toContain("gifts are already out");
  });
});

describe("solo DEMO round", () => {
  it("plays you + 3 simulated players, and NEW during a demo ends it and opens a real round", async () => {
    const h = harness();
    const d = await h.say("solo", "DEMO");
    expect(d.replies.map((o) => o.kind)).toEqual(["reply", "gift"]);
    expect(d.wakeAt!.getTime() - h.now.getTime()).toBe(60_000);
    const s = await h.say("solo", "STATUS");
    expect(s.texts[0]).toContain("demo round");
    const n = await h.say("solo", "NEW 30m");
    expect(n.texts[0]).toContain("is open");
    const { rows } = await sql.query<{ kind: string; phase: string }>("select kind, phase from rounds order by created_at, kind");
    expect(rows).toEqual([
      { kind: "demo", phase: "expired" },
      { kind: "normal", phase: "lobby" },
    ]);
  });

  it("the simulated players answer at reveal, so one real answer closes it", async () => {
    const h = harness();
    await h.say("solo", "DEMO");
    const revealed = await h.advance(1);
    const mine = revealed.filter((o) => o.personId === "solo");
    expect(mine.map((o) => o.kind)).toEqual(["confession", "unwrap"]);
    expect(mine[0]!.text).toBe(demoConfession(3));
    expect(mine[0]!.text).toContain(DICE_RULE_LINE);
    expect(mine[1]!.text).toContain("👉 Next: reply YES or NO by the dice rule above. The simulated players are done");
    expect(mine[1]!.effect).toEqual({ type: "screen", name: "confetti" });
    const nudge = await h.say("solo", "hmm what now");
    expect(nudge.texts[0]).toBe(`Reply YES or NO.\n${DICE_RULE_LINE}`);
    const done = await h.say("solo", "YES");
    expect(done.texts.at(-1)).toMatch(/^🎲 The dice say anywhere from \d to 4 of 4 peeked\.[\s\S]*Best guess: about \d\.[\s\S]*3 of the 4 players were simulated/);
    const { rows } = await sql.query<{ yes_count: number; no_count: number }>("select yes_count, no_count from rounds");
    expect(rows[0]!.yes_count + rows[0]!.no_count).toBe(4);
  });
});

describe("privacy", () => {
  it("never stores who answered what: players have no answer column", async () => {
    const { rows } = await sql.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'players'",
    );
    const cols = rows.map((r) => r.column_name);
    expect(cols).toContain("answered_at");
    expect(cols.some((c) => /answer$|^yes|^no|vote/.test(c))).toBe(false);
  });

  it("logs and the turn mirror never contain names, gift text, join codes or answers", async () => {
    const h = harness();
    const ps = ["Adaeze", "Babatunde", "Chiamaka"];
    const code = await openRound(h, ps, { duration: "10m" });
    for (const p of ps) await h.say("host", `GIFT ${p}: the hidden ${p} parcel`);
    await h.say("host", "SEND");
    await h.advance(10);
    await h.say("Adaeze", "YES");
    await h.say("Babatunde", "NO");
    await h.say("Chiamaka", "YES");
    const all = h.logs.join("\n");
    for (const p of ps) expect(all).not.toContain(p);
    expect(all).not.toContain("parcel");
    expect(all).not.toContain(code);
    expect(all).not.toMatch(/^(YES|NO)$/m);
    expect(all).toContain("[confession answer]");
    expect(all).toContain("[gift under invisible ink]");
  });
});
