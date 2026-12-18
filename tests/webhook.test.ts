import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import type { ChatMessageInput, SendResult } from "../src/linq/client.js";
import { createWebhookHandler, resetDedupeForTests, type WebhookDeps } from "../src/server/webhook.js";
import { signStandardWebhook } from "../src/server/verify.js";

const SECRET = "whsec_" + Buffer.from("peekless-test-secret-0123456789ab").toString("base64");
const NOW = 1_766_000_000;
const HANDLE = "+15551234567";

type Sent = { chatId: string; input: ChatMessageInput };

function setup(opts: { env?: Record<string, string>; results?: SendResult[] } = {}) {
  const sent: Sent[] = [];
  const logs: Record<string, unknown>[] = [];
  const results = [...(opts.results ?? [])];
  const deps: WebhookDeps = {
    config: () =>
      loadConfig({ LINQ_API_KEY: "k", LINQ_WEBHOOK_SECRET: SECRET, LIVE_REPLIES: "true", HASH_SECRET: "h", ...opts.env }),
    sender: () => ({
      async sendToChat(chatId, input) {
        sent.push({ chatId, input });
        return results.shift() ?? { ok: true, status: 200, messageId: "m" };
      },
    }),
    nowSeconds: () => NOW,
    log: (e) => logs.push(e),
  };
  const app = new Hono();
  app.post("/api/linq/webhook", createWebhookHandler(deps));
  return { app, sent, logs };
}

function received(text: string, over: { eventId?: string; direction?: string; isMe?: boolean; service?: string; isGroup?: boolean; type?: string } = {}) {
  return {
    api_version: "v3",
    webhook_version: "2026-02-03",
    event_type: over.type ?? "message.received",
    event_id: over.eventId ?? "evt-1",
    created_at: "2026-12-18T10:00:00Z",
    trace_id: "t",
    partner_id: "p",
    data: {
      chat: { id: "chat-1", is_group: over.isGroup ?? false, owner_handle: { handle: "+14045630924", is_me: true } },
      id: "msg-1",
      direction: over.direction ?? "inbound",
      sender_handle: { handle: HANDLE, is_me: over.isMe ?? false, service: over.service ?? "iMessage" },
      parts: [{ type: "text", value: text }],
      service: over.service ?? "iMessage",
    },
  };
}

function post(app: Hono, payload: unknown, opts: { ts?: number; secret?: string; id?: string; sig?: string } = {}) {
  const body = JSON.stringify(payload);
  const ts = opts.ts ?? NOW;
  const id = opts.id ?? "wh-1";
  const sig = opts.sig ?? signStandardWebhook(opts.secret ?? SECRET, id, ts, body);
  return app.request("/api/linq/webhook?version=2026-02-03", {
    method: "POST",
    headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": sig },
    body,
  });
}

beforeEach(() => resetDedupeForTests());

describe("webhook signature and replay guard", () => {
  it("accepts a valid signature and replies to START", async () => {
    const { app, sent } = setup();
    const res = await post(app, received("START"));
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.chatId).toBe("chat-1");
    expect(sent[0]!.input.text).toContain("Peekless");
    expect(sent[0]!.input.idempotencyKey).toBe("evt-1:0");
  });

  it("rejects a bad signature", async () => {
    const { app, sent } = setup();
    const res = await post(app, received("START"), { secret: "whsec_" + Buffer.from("wrong").toString("base64") });
    expect(res.status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it("rejects a tampered body", async () => {
    const { app, sent } = setup();
    const goodSig = signStandardWebhook(SECRET, "wh-1", NOW, JSON.stringify(received("START")));
    const res = await post(app, received("INK"), { sig: goodSig });
    expect(res.status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it("rejects a timestamp older than 300 seconds, and one too far in the future", async () => {
    const { app, sent } = setup();
    expect((await post(app, received("START"), { ts: NOW - 301 })).status).toBe(401);
    expect((await post(app, received("START"), { ts: NOW + 301 })).status).toBe(401);
    expect((await post(app, received("START"), { ts: NOW - 299, id: "wh-2" })).status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("accepts any matching signature in a space-separated list (secret rotation)", async () => {
    const { app, sent } = setup();
    const body = received("START");
    const good = signStandardWebhook(SECRET, "wh-1", NOW, JSON.stringify(body));
    const res = await post(app, body, { sig: `v1,AAAA ${good}` });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("returns 503 and sends nothing when no secret is configured", async () => {
    const { app, sent } = setup({ env: { LINQ_WEBHOOK_SECRET: "" } });
    expect((await post(app, received("START"))).status).toBe(503);
    expect(sent).toHaveLength(0);
  });
});

describe("webhook event handling", () => {
  it("ignores a duplicate delivery of the same event_id", async () => {
    const { app, sent } = setup();
    await post(app, received("START"));
    const res = await post(app, received("START"), { id: "wh-retry" });
    expect(await res.json()).toMatchObject({ duplicate: true });
    expect(sent).toHaveLength(1);
  });

  it("ignores outbound echoes and our own handle", async () => {
    const { app, sent } = setup();
    await post(app, received("START", { direction: "outbound", eventId: "e2" }));
    await post(app, received("START", { isMe: true, eventId: "e3" }));
    expect(sent).toHaveLength(0);
  });

  it("ignores other event types and group chats", async () => {
    const { app, sent } = setup();
    await post(app, received("START", { type: "message.delivered", eventId: "e4" }));
    await post(app, received("START", { isGroup: true, eventId: "e5" }));
    expect(sent).toHaveLength(0);
  });

  it("sends nothing while LIVE_REPLIES is off", async () => {
    const { app, sent } = setup({ env: { LIVE_REPLIES: "false" } });
    const res = await post(app, received("START"));
    expect(await res.json()).toMatchObject({ live: false, replies: 1 });
    expect(sent).toHaveLength(0);
  });

  it("INK on iMessage sends a plain teaser then a bubble under invisible ink", async () => {
    const { app, sent } = setup();
    await post(app, received("ink"));
    expect(sent).toHaveLength(2);
    expect(sent[0]!.input.effect).toBeUndefined();
    expect(sent[1]!.input.effect).toEqual({ type: "bubble", name: "invisible" });
    expect(sent[1]!.input.idempotencyKey).toBe("evt-1:1");
  });

  it("INK on SMS explains instead of sending a gift in plain text", async () => {
    const { app, sent } = setup();
    await post(app, received("INK", { service: "SMS" }));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.input.effect).toBeUndefined();
    expect(sent[0]!.input.text).toContain("not iMessage");
  });

  it("stays silent on opt-out words, including ones that look like commands", async () => {
    const { app, sent } = setup();
    for (const [i, w] of ["STOP", "stop", "Unsubscribe", "END", "quit", "Cancel", "opt out"].entries()) {
      await post(app, received(w, { eventId: `oo-${i}` }), { id: `wh-oo-${i}` });
    }
    expect(sent).toHaveLength(0);
  });

  it("returns 500 on a retryable send failure, then processes Linq's retry", async () => {
    const { app, sent } = setup({
      results: [{ ok: false, status: 503, code: 3006, retryable: true, retryAfter: undefined, message: "x" }],
    });
    expect((await post(app, received("START"))).status).toBe(500);
    expect((await post(app, received("START"), { id: "wh-retry" })).status).toBe(200);
    expect(sent).toHaveLength(2);
    expect(sent[0]!.input.idempotencyKey).toBe(sent[1]!.input.idempotencyKey);
  });

  it("does not retry a non-retryable failure such as 2008", async () => {
    const { app } = setup({
      results: [{ ok: false, status: 403, code: 2008, retryable: false, retryAfter: undefined, message: "x" }],
    });
    expect((await post(app, received("START"))).status).toBe(200);
  });

  it("never logs the raw handle or the message text", async () => {
    const { app, logs } = setup();
    await post(app, received("START"));
    await post(app, received("my secret words", { eventId: "e9" }), { id: "wh-9" });
    const all = JSON.stringify(logs);
    expect(all).not.toContain(HANDLE);
    expect(all).not.toContain("5551234567");
    expect(all).not.toContain("secret words");
    expect(all).toMatch(/u_[0-9a-f]{24}/);
  });
});
