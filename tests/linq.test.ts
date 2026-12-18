import { describe, expect, it } from "vitest";
import { buildChatMessageBody, INVISIBLE_INK, LinqClient } from "../src/linq/client.js";
import { parseWebhookEvent } from "../src/linq/events.js";
import { hashPersonId, normalizeHandle } from "../src/privacy/hash.js";

describe("Linq message payloads (OpenAPI SendMessageToChatRequest)", () => {
  it("a gift carries effect { type: bubble, name: invisible } inside message", () => {
    const body = buildChatMessageBody({ text: "Look in the blue tin", effect: INVISIBLE_INK, idempotencyKey: "r1:gift:u_1" });
    expect(body).toEqual({
      message: {
        parts: [{ type: "text", value: "Look in the blue tin" }],
        effect: { type: "bubble", name: "invisible" },
        idempotency_key: "r1:gift:u_1",
      },
    });
  });

  it("a plain reply has no effect and no opt-out override", () => {
    const body = buildChatMessageBody({ text: "hi" });
    expect(body).toEqual({ message: { parts: [{ type: "text", value: "hi" }] } });
  });

  it("sendToChat posts to /v3/chats/{id}/messages with a bearer token", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const client = new LinqClient({
      apiKey: "test-key",
      fetchImpl: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ chat_id: "c", message: { id: "m-1" } }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    const r = await client.sendToChat("chat-1", { text: "hi", effect: INVISIBLE_INK });
    expect(r).toMatchObject({ ok: true, messageId: "m-1" });
    expect(calls[0]!.url).toBe("https://api.linqapp.com/api/partner/v3/chats/chat-1/messages");
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(JSON.parse(String(calls[0]!.init.body)).message.effect).toEqual(INVISIBLE_INK);
  });

  it("maps 429 to retryable with retry_after, and 2008 to not retryable", async () => {
    const mk = (status: number, error: object) =>
      new LinqClient({
        apiKey: "k",
        fetchImpl: (async () => new Response(JSON.stringify({ success: false, error }), { status })) as unknown as typeof fetch,
      });
    expect(await mk(429, { status: 429, code: 1007, message: "slow", retry_after: 45 }).sendToChat("c", { text: "x" })).toMatchObject({
      ok: false,
      retryable: true,
      retryAfter: 45,
      code: 1007,
    });
    expect(await mk(403, { status: 403, code: 2008, message: "not allowed" }).sendToChat("c", { text: "x" })).toMatchObject({
      ok: false,
      retryable: false,
      code: 2008,
    });
  });
});

describe("webhook event parsing", () => {
  it("parses the 2025-01-01 shape as a fallback", () => {
    const parsed = parseWebhookEvent({
      event_id: "e",
      event_type: "message.received",
      data: { chat_id: "c", from: "+15550001111", is_from_me: false, from_handle: { handle: "+15550001111", service: "SMS" }, message: { parts: [{ type: "text", value: "START" }] } },
    });
    expect(parsed).toMatchObject({ kind: "inbound_text", msg: { chatId: "c", service: "SMS", text: "START" } });
  });

  it("ignores payloads without an event_id", () => {
    expect(parseWebhookEvent({ event_type: "message.received" })).toMatchObject({ kind: "ignored", reason: "no_event_id" });
  });
});

describe("hashed person ids", () => {
  it("are u_ + 24 hex and stable across phone formatting and email casing", () => {
    const a = hashPersonId("+1 (555) 123-4567", "s");
    expect(a).toMatch(/^u_[0-9a-f]{24}$/);
    expect(hashPersonId("+15551234567", "s")).toBe(a);
    expect(hashPersonId("Someone@Example.com", "s")).toBe(hashPersonId("someone@example.com", "s"));
    expect(hashPersonId("+15551234567", "other")).not.toBe(a);
    expect(normalizeHandle(" Someone@Example.com ")).toBe("someone@example.com");
  });
});
