import type { Hono } from "hono";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resultText, rollAdvice } from "../src/game/copy.js";
import { estimate } from "../src/game/estimator.js";
import { createApp } from "../src/routes.js";
import { loadConfig } from "../src/config.js";
import type { ChatMessageInput, SendResult } from "../src/linq/client.js";
import type { AppDeps } from "../src/server/deps.js";
import { signStandardWebhook } from "../src/server/verify.js";
import { createMemorySql } from "../src/store/pglite.js";
import type { Sql } from "../src/store/sql.js";
import { Store } from "../src/store/store.js";

const SECRET = "whsec_" + Buffer.from("peekless-test-secret-0123456789ab").toString("base64");
const NOW_S = 1_766_000_000;
const HANDLE = "+15551234567";
const BOT = "+14045630924";

type Sent = { chatId: string; input: ChatMessageInput };
let sql: Sql;

beforeAll(async () => {
  sql = await createMemorySql();
});
beforeEach(async () => {
  await sql.query("truncate players, rounds, people, events, turns");
});

function setup(opts: { env?: Record<string, string>; results?: SendResult[]; noDb?: boolean } = {}) {
  const sent: Sent[] = [];
  const logs: Record<string, unknown>[] = [];
  const background: Promise<unknown>[] = [];
  const results = [...(opts.results ?? [])];
  const clock = { now: new Date(NOW_S * 1000) };
  const gate: { hold?: Promise<void> } = {};
  const deps: AppDeps = {
    config: () =>
      loadConfig({ LINQ_API_KEY: "k", LINQ_WEBHOOK_SECRET: SECRET, LIVE_REPLIES: "true", HASH_SECRET: "h", LINQ_NUMBER: BOT, TICK_SECRET: "tick-secret", ...opts.env }),
    store: async () => (opts.noDb ? undefined : new Store(sql)),
    sender: () => ({
      async sendToChat(chatId: string, input: ChatMessageInput): Promise<SendResult> {
        sent.push({ chatId, input });
        return results.shift() ?? { ok: true, status: 200, messageId: "m" };
      },
    }),
    now: () => clock.now,
    log: (e) => logs.push(e),
    defer: (p) => background.push(p),
    sleep: async () => {
      if (gate.hold) await gate.hold;
    },
  };
  const app = createApp(deps);
  const settle = () => Promise.all(background.splice(0));
  return { app, sent, logs, clock, settle, gate };
}

let evt = 0;
function received(text: string, over: { eventId?: string; direction?: string; isMe?: boolean; service?: string; isGroup?: boolean; type?: string; handle?: string; chat?: string } = {}) {
  return {
    api_version: "v3",
    webhook_version: "2026-02-03",
    event_type: over.type ?? "message.received",
    event_id: over.eventId ?? `evt-${++evt}`,
    created_at: "2026-12-18T10:00:00Z",
    trace_id: "t",
    partner_id: "p",
    data: {
      chat: { id: over.chat ?? "chat-1", is_group: over.isGroup ?? false, owner_handle: { handle: BOT, is_me: true } },
      id: "msg-1",
      direction: over.direction ?? "inbound",
      sender_handle: { handle: over.handle ?? HANDLE, is_me: over.isMe ?? false, service: over.service ?? "iMessage" },
      parts: [{ type: "text", value: text }],
      service: over.service ?? "iMessage",
    },
  };
}

function post(app: Hono, payload: unknown, opts: { ts?: number; secret?: string; id?: string; sig?: string } = {}) {
  const body = JSON.stringify(payload);
  const ts = opts.ts ?? NOW_S;
  const id = opts.id ?? `wh-${Math.random()}`;
  const sig = opts.sig ?? signStandardWebhook(opts.secret ?? SECRET, id, ts, body);
  return app.request("/api/linq/webhook?version=2026-02-03", {
    method: "POST",
    headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": sig },
    body,
  });
}

describe("webhook signature and replay guard", () => {
  it("accepts a valid signature and replies to START from the engine", async () => {
    const { app, sent } = setup();
    const res = await post(app, received("START", { eventId: "evt-start" }));
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.chatId).toBe("chat-1");
    expect(sent[0]!.input.text).toContain("Peekless");
    expect(sent[0]!.input.idempotencyKey).toBe("evt-start:r:0");
  });

  it("rejects a bad signature", async () => {
    const { app, sent } = setup();
    const res = await post(app, received("START"), { secret: "whsec_" + Buffer.from("wrong").toString("base64") });
    expect(res.status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it("rejects a tampered body", async () => {
    const { app, sent } = setup();
    const goodSig = signStandardWebhook(SECRET, "wh-1", NOW_S, JSON.stringify(received("START", { eventId: "x" })));
    const res = await post(app, received("NEW", { eventId: "x" }), { sig: goodSig, id: "wh-1" });
    expect(res.status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it("rejects a timestamp older than 300 seconds, and one too far in the future", async () => {
    const { app, sent } = setup();
    expect((await post(app, received("START"), { ts: NOW_S - 301 })).status).toBe(401);
    expect((await post(app, received("START"), { ts: NOW_S + 301 })).status).toBe(401);
    expect((await post(app, received("START"), { ts: NOW_S - 299 })).status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("accepts any matching signature in a space-separated list (secret rotation)", async () => {
    const { app, sent } = setup();
    const body = received("START");
    const good = signStandardWebhook(SECRET, "wh-1", NOW_S, JSON.stringify(body));
    const res = await post(app, body, { sig: `v1,AAAA ${good}`, id: "wh-1" });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("returns 503 and sends nothing when no secret or no database is configured", async () => {
    const a = setup({ env: { LINQ_WEBHOOK_SECRET: "" } });
    expect((await post(a.app, received("START"))).status).toBe(503);
    const b = setup({ noDb: true });
    expect((await post(b.app, received("START"))).status).toBe(503);
    expect([...a.sent, ...b.sent]).toHaveLength(0);
  });
});

describe("webhook event handling", () => {
  it("ignores a duplicate delivery of the same event_id, across instances (stored in Postgres)", async () => {
    const one = setup();
    const two = setup();
    await post(one.app, received("START", { eventId: "dup" }));
    const res = await post(two.app, received("START", { eventId: "dup" }));
    expect(await res.json()).toMatchObject({ duplicate: true });
    expect(one.sent.length + two.sent.length).toBe(1);
  });

  it("ignores outbound echoes, our own handle, other event types and group chats", async () => {
    const { app, sent } = setup();
    await post(app, received("START", { direction: "outbound" }));
    await post(app, received("START", { isMe: true }));
    await post(app, received("START", { type: "message.delivered" }));
    await post(app, received("START", { isGroup: true }));
    expect(sent).toHaveLength(0);
  });

  it("runs the engine but sends nothing while LIVE_REPLIES is off", async () => {
    const { app, sent } = setup({ env: { LIVE_REPLIES: "false" } });
    const res = await post(app, received("START"));
    expect(await res.json()).toMatchObject({ live: false, replies: 1 });
    expect(sent).toHaveLength(0);
  });

  it("DEMO on iMessage: an intro, then the gift under invisible ink, and a wake-up reveals it", async () => {
    const { app, sent, clock, settle, gate } = setup();
    let release = () => {};
    gate.hold = new Promise<void>((r) => (release = r)); // hold the background sleep
    await post(app, received("DEMO", { eventId: "d1" }));
    expect(sent).toHaveLength(2);
    expect(sent[0]!.input.effect).toBeUndefined();
    expect(sent[0]!.input.text).toContain("3 simulated players");
    expect(sent[1]!.input.effect).toEqual({ type: "bubble", name: "invisible" });
    clock.now = new Date((NOW_S + 61) * 1000); // the background wake-up runs after the reveal time
    gate.hold = undefined;
    release();
    await settle();
    const after = sent.slice(2).map((s) => s.input);
    expect(after[0]!.text).toContain("Roll a die in private");
    expect(after[0]!.text).toContain("simulated players have already answered");
    expect(after[1]!.effect).toEqual({ type: "screen", name: "confetti" });
    await post(app, received("NO"));
    const last = sent.at(-1)!.input.text!;
    expect(last).toMatch(/The dice say anywhere from \d to 4 of 4 peeked\./);
    expect(last).toContain("3 of the 4 players were simulated");
  });

  it("DEMO on SMS: no ink, the gift stays sealed until REVEAL", async () => {
    const { app, sent } = setup();
    await post(app, received("DEMO", { service: "SMS" }));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.input.text).toContain("isn't on iMessage");
    await post(app, received("REVEAL", { service: "SMS" }));
    expect(sent.some((s) => s.input.text?.startsWith("🎁 Unwrapped!"))).toBe(true);
    expect(sent.every((s) => s.input.effect?.name !== "invisible")).toBe(true);
  });

  it("a real round across three phones: gifts fan out under ink to each player's own chat", async () => {
    const { app, sent, settle } = setup();
    const opened = await post(app, received("NEW 10m", { handle: "+15550000001", chat: "c-host" }));
    expect(opened.status).toBe(200);
    const code = sent[0]!.input.text!.match(/PEEK-[A-Z0-9]{4}/)![0];
    for (const [i, name] of ["Ada", "Ben", "Chi"].entries()) {
      await post(app, received(`JOIN ${code} ${name}`, { handle: `+1555000001${i}`, chat: `c-${name}` }));
      await post(app, received(`GIFT ${name}: secret ${name}`, { handle: "+15550000001", chat: "c-host" }));
    }
    await settle();
    sent.length = 0;
    await post(app, received("SEND", { handle: "+15550000001", chat: "c-host" }));
    await settle();
    for (const name of ["Ada", "Ben", "Chi"]) {
      const mine = sent.filter((s) => s.chatId === `c-${name}`).map((s) => s.input);
      expect(mine).toHaveLength(2);
      expect(mine[0]!.effect).toBeUndefined(); // the gift is never the first message
      expect(mine[1]!.effect).toEqual({ type: "bubble", name: "invisible" });
      expect(mine[1]!.text).toBe(`🎁 secret ${name}`);
    }
  });

  it("STOP sends exactly one courtesy reply that overrides Linq's opt-out, then silence until START", async () => {
    const { app, sent } = setup();
    await post(app, received("STOP"));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.input.overrideOptout).toBe(true);
    await post(app, received("hello?"));
    await post(app, received("DEMO"));
    expect(sent).toHaveLength(1);
    await post(app, received("START"));
    expect(sent).toHaveLength(2);
  });

  it("retries a retryable send with the same idempotency key, and gives up on 2008", async () => {
    const a = setup({ results: [{ ok: false, status: 429, code: undefined, retryable: true, retryAfter: 1, message: "x" }] });
    expect((await post(a.app, received("START"))).status).toBe(200);
    expect(a.sent).toHaveLength(2);
    expect(a.sent[0]!.input.idempotencyKey).toBe(a.sent[1]!.input.idempotencyKey);
    const b = setup({ results: [{ ok: false, status: 403, code: 2008, retryable: false, retryAfter: undefined, message: "x" }] });
    expect((await post(b.app, received("START"))).status).toBe(200);
    expect(b.sent).toHaveLength(1);
  });

  it("never logs the raw handle or the message text", async () => {
    const { app, logs } = setup();
    await post(app, received("START"));
    await post(app, received("my secret words"));
    const all = JSON.stringify(logs);
    expect(all).not.toContain(HANDLE);
    expect(all).not.toContain("5551234567");
    expect(all).not.toContain("secret words");
    expect(all).toMatch(/u_[0-9a-f]{24}/);
  });
});

describe("public endpoints", () => {
  it("/api/turns shows the last 5 turns with no handles, gift text, names, codes or answers", async () => {
    const { app, settle } = setup();
    await post(app, received("NEW", { handle: "host@example.com", chat: "c-host" }));
    const { rows } = await sql.query<{ code: string }>("select code from rounds");
    const code = rows[0]!.code;
    for (const [i, name] of ["Adaeze", "Bolu", "Chika"].entries()) {
      await post(app, received(`JOIN ${code} ${name}`, { handle: `+1555000002${i}`, chat: `c-${name}` }));
      await post(app, received(`GIFT ${name}: the hidden parcel for ${name}`, { handle: "host@example.com", chat: "c-host" }));
    }
    await post(app, received("SEND", { handle: "host@example.com", chat: "c-host" }));
    await post(app, received("REVEAL NOW", { handle: "host@example.com", chat: "c-host" }));
    await post(app, received("YES", { handle: "+15550000020", chat: "c-Adaeze" }));
    await post(app, received("call me on +44 7700 900123 or ada@example.org", { handle: "+15550000021", chat: "c-Bolu" }));
    await settle();
    const res = await app.request("/api/turns");
    const json = (await res.json()) as { turns: { text: string }[] };
    expect(json.turns).toHaveLength(5);
    const { rows: all } = await sql.query<{ text: string }>("select text from turns");
    const everything = JSON.stringify(all) + JSON.stringify(json);
    for (const leak of ["example.com", "example.org", "+1555", "7700", "Adaeze", "Bolu", "Chika", "parcel", code]) {
      expect(everything).not.toContain(leak);
    }
    expect(everything).not.toMatch(/"(YES|NO)"/);
  });

  it("/api/trace needs the secret and returns redacted turns in a window", async () => {
    const { app } = setup();
    await post(app, received("DEMO"));
    await post(app, received("REVEAL"));
    expect((await app.request("/api/trace?since=2025-01-01T00:00:00Z")).status).toBe(401);
    const res = await app.request(`/api/trace?since=2025-01-01T00:00:00Z&until=${new Date((NOW_S + 5) * 1000).toISOString()}`, { headers: { authorization: "Bearer tick-secret" } });
    const json = (await res.json()) as { turns: { direction: string; text: string }[] };
    expect(json.turns.map((t) => t.direction)).toEqual(["in", "out", "out", "in", "out", "out"]);
    expect(json.turns[2]!.text).toBe("[gift under invisible ink]");
    // The demo player's placeholder name "You" must not turn every "you" into [name].
    expect(json.turns[1]!.text).toContain("Demo round: you + 3 simulated players (Sim Ada, Sim Ben, Sim Chidi)");
    expect(json.turns[1]!.text).toContain("Peek if you dare");
    expect(JSON.stringify(json)).not.toContain(HANDLE);
  });

  it("/api/tick needs the secret, then reveals due rounds", async () => {
    const { app, sent, clock } = setup();
    await post(app, received("DEMO"));
    expect((await app.request("/api/tick", { method: "POST" })).status).toBe(401);
    expect((await app.request("/api/tick", { method: "POST", headers: { authorization: "Bearer nope" } })).status).toBe(401);
    clock.now = new Date((NOW_S + 120) * 1000);
    const before = sent.length;
    const res = await app.request("/api/tick", { method: "POST", headers: { authorization: "Bearer tick-secret" } });
    expect(await res.json()).toMatchObject({ ok: true, due: 2, sent: 2 });
    expect(sent.length).toBe(before + 2);
  });

  it("/api/brain plays a DEMO in the web sandbox, apart from the live number", async () => {
    const { app, sent } = setup();
    const say = async (text: string) =>
      (await (await app.request("/api/brain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: "judge-session-1", text }) })).json()) as {
        ok: boolean;
        replies: { text: string; ink: boolean; effect?: string }[];
      };
    const d = await say("DEMO");
    expect(d.ok).toBe(true);
    expect(d.replies[0]!.text).toContain("simulated");
    expect(d.replies[1]!.ink).toBe(true);
    const r = await say("REVEAL");
    expect(r.replies.map((x) => x.effect ?? "")).toContain("screen/confetti");
    const y = await say("YES");
    expect(y.replies.at(-1)!.text).toContain("of 4 peeked");
    expect(sent).toHaveLength(0); // nothing went to Linq
    const { rows } = await sql.query<{ realm: string }>("select distinct realm from rounds");
    expect(rows.map((x) => x.realm)).toEqual(["web"]);
    const bad = await app.request("/api/brain", { method: "POST", body: JSON.stringify({ session_id: "x", text: "hi" }) });
    expect(bad.status).toBe(400);
  });

  it("the page shows the START and DEMO buttons, a QR code and live counts", async () => {
    const { app } = setup();
    await post(app, received("DEMO"));
    const body = await (await app.request("/")).text();
    expect(body).toContain(`href="sms:${BOT}?&amp;body=START"`);
    expect(body).toContain(`href="sms:${BOT}?&amp;body=DEMO"`);
    expect(body).toContain("<svg");
    expect(body).toMatch(/<b>1<\/b>solo DEMO rounds/);
    expect(body).toMatch(/<b>0<\/b>real rounds finished/);
  });

  it("the page's browser tester has a die roller that never sends the roll (v2)", async () => {
    const { app } = setup();
    const body = await (await app.request("/")).text();
    expect(body).toContain('id="roll"');
    expect(body).toContain("🎲 Roll a die");
    for (let die = 1; die <= 6; die++) expect(body).toContain(JSON.stringify(rollAdvice(die)));
    expect(body).toContain("crypto.getRandomValues");
    // Only the two v1 calls exist: /api/brain (session id + typed text) and /api/turns.
    expect(body.match(/fetch\(/g)).toHaveLength(2);
  });

  it("the page's example result is the engine's real range-first output (v2)", async () => {
    const { app } = setup();
    const body = await (await app.request("/")).text();
    expect(body).toContain(resultText(estimate(3, 6), 6, 6).split("\n")[0]!);
    expect(body).not.toContain("about 2 of 6");
  });

  it("/api/health reports the database", async () => {
    const { app } = setup({ env: { DATABASE_URL: "postgres://configured" } });
    const json = (await (await app.request("/api/health")).json()) as Record<string, unknown>;
    expect(json.database).toBe("ok");
    expect(JSON.stringify(json)).not.toContain("postgres://");
  });
});
