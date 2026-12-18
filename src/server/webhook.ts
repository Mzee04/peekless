import type { Context } from "hono";
import { loadConfig, type Config } from "../config.js";
import { spikeReplies } from "../game/spike.js";
import { LinqClient, type ChatMessageInput, type SendResult } from "../linq/client.js";
import { parseWebhookEvent } from "../linq/events.js";
import { hashPersonId } from "../privacy/hash.js";
import { verifyStandardWebhook } from "./verify.js";

export interface Sender {
  sendToChat(chatId: string, input: ChatMessageInput): Promise<SendResult>;
}

export interface WebhookDeps {
  config: () => Config;
  sender: (config: Config) => Sender | undefined;
  nowSeconds: () => number;
  log: (entry: Record<string, unknown>) => void;
}

export const defaultDeps: WebhookDeps = {
  config: () => loadConfig(),
  sender: (config) => (config.linqApiKey ? new LinqClient({ apiKey: config.linqApiKey, baseUrl: config.linqApiBaseUrl }) : undefined),
  nowSeconds: () => Math.floor(Date.now() / 1000),
  // Structured, PII-free logs only: hashed ids, never handles or message text.
  log: (entry) => console.log(JSON.stringify(entry)),
};

// Per-instance dedupe. Cross-instance duplicates are made harmless by Linq's
// idempotency keys (`${event_id}:${i}`), which return the original send.
const seen = new Map<string, number>();
function firstTime(eventId: string): boolean {
  if (seen.has(eventId)) return false;
  seen.set(eventId, Date.now());
  if (seen.size > 2000) {
    const cutoff = Date.now() - 2 * 3600_000;
    for (const [id, at] of seen) if (at < cutoff) seen.delete(id);
  }
  return true;
}
export function resetDedupeForTests() {
  seen.clear();
}

export function createWebhookHandler(deps: WebhookDeps = defaultDeps) {
  return async (c: Context) => {
    const started = Date.now();
    const config = deps.config();
    const rawBody = await c.req.text();
    const verified = verifyStandardWebhook({
      secret: config.linqWebhookSecret,
      headers: {
        id: c.req.header("webhook-id"),
        timestamp: c.req.header("webhook-timestamp"),
        signature: c.req.header("webhook-signature"),
      },
      rawBody,
      nowSeconds: deps.nowSeconds(),
    });
    if (!verified.ok) {
      deps.log({ evt: "webhook_rejected", reason: verified.reason });
      return c.json({ ok: false, error: verified.reason }, verified.reason === "no_secret" ? 503 : 401);
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return c.json({ ok: false, error: "bad_json" }, 400);
    }
    const parsed = parseWebhookEvent(body);
    if (parsed.kind === "ignored") {
      return c.json({ ok: true, ignored: parsed.reason });
    }
    const msg = parsed.msg;
    if (!firstTime(msg.eventId)) return c.json({ ok: true, duplicate: true });
    if (msg.isGroup) return c.json({ ok: true, ignored: "group_chat" });

    const person = config.hashSecret ? hashPersonId(msg.senderHandle, config.hashSecret) : "u_unknown";
    const replies = spikeReplies(msg.text, msg.service);
    const sender = deps.sender(config);
    if (!config.liveReplies || !sender) {
      deps.log({ evt: "reply_suppressed", person, service: msg.service, replies: replies.length, live: config.liveReplies });
      return c.json({ ok: true, live: false, replies: replies.length });
    }

    let sent = 0;
    for (const [i, reply] of replies.entries()) {
      const result = await sender.sendToChat(msg.chatId, { ...reply, idempotencyKey: `${msg.eventId}:${i}` });
      if (!result.ok) {
        deps.log({ evt: "send_failed", person, status: result.status, code: result.code, retryable: result.retryable });
        // Retryable: let Linq redeliver (forget the event so the retry is
        // processed); idempotency keys stop the sends that worked from repeating.
        if (result.retryable) {
          seen.delete(msg.eventId);
          return c.json({ ok: false, error: "send_failed_retryable" }, 500);
        }
        break;
      }
      sent++;
    }
    deps.log({ evt: "reply", person, service: msg.service, sent, ms: Date.now() - started });
    return c.json({ ok: true, sent });
  };
}
