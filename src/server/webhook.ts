import type { Context } from "hono";
import { handleInbound, tick, type Handled, type Outgoing } from "../game/engine.js";
import { parseWebhookEvent } from "../linq/events.js";
import { hashPersonId } from "../privacy/hash.js";
import type { Store } from "../store/store.js";
import { deliver, type Sender } from "./deliver.js";
import type { AppDeps } from "./deps.js";
import { verifyStandardWebhook } from "./verify.js";

/** A round due within this window gets a background wake-up (demo and short rounds). */
const WAKE_WINDOW_MS = 4 * 60_000;

export function turnLogger(store: Store, deps: AppDeps, startedMs: number) {
  return async (o: Outgoing, ok: boolean) => {
    await store
      .logTurn({ at: deps.now(), realm: "live", direction: "out", role: o.role, text: ok ? o.log : `[not delivered] ${o.log}`, latencyMs: Date.now() - startedMs })
      .catch(() => {});
  };
}

/** Runs due rounds and sends what they produce (used by /api/tick and wake-ups). */
export async function tickAndDeliver(deps: AppDeps, store: Store, sender: Sender | undefined, botNumber: string | undefined) {
  const started = Date.now();
  const outs = await tick({ store, realm: "live", now: deps.now(), botNumber });
  if (!sender || outs.length === 0) return { due: outs.length, sent: 0, failed: 0 };
  const r = await deliver(sender, outs, { log: deps.log, sleep: deps.sleep, onResult: turnLogger(store, deps, started) });
  return { due: outs.length, ...r };
}

export function createWebhookHandler(deps: AppDeps) {
  return async (c: Context) => {
    const started = Date.now();
    const now = deps.now();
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
      nowSeconds: Math.floor(now.getTime() / 1000),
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
    if (parsed.kind === "ignored") return c.json({ ok: true, ignored: parsed.reason });
    const msg = parsed.msg;
    if (msg.isGroup) return c.json({ ok: true, ignored: "group_chat" });
    if (!config.hashSecret) return c.json({ ok: false, error: "not_configured" }, 503);

    let store: Store | undefined;
    try {
      store = await deps.store(config);
    } catch (e) {
      deps.log({ evt: "db_error", error: (e as Error)?.name });
    }
    if (!store) return c.json({ ok: false, error: "no_database" }, 503); // Linq retries later

    // At-least-once delivery: the first time an event id is seen wins, across instances.
    if (!(await store.recordEvent(msg.eventId, now))) return c.json({ ok: true, duplicate: true });

    const person = hashPersonId(msg.senderHandle, config.hashSecret);
    const engine = { store, realm: "live" as const, now, botNumber: config.linqNumber };
    let handled: Handled;
    try {
      handled = await handleInbound(engine, { personId: person, chatId: msg.chatId, service: msg.service, text: msg.text }, msg.eventId);
    } catch (e) {
      deps.log({ evt: "engine_error", person, error: (e as Error)?.name });
      await store.forgetEvent(msg.eventId).catch(() => {});
      return c.json({ ok: false, error: "engine_error" }, 500); // let Linq redeliver
    }
    await store.logTurn({ at: now, realm: "live", direction: "in", role: handled.role, text: handled.inboundLog }).catch(() => {});

    const sender = deps.sender(config);
    if (!config.liveReplies || !sender) {
      deps.log({ evt: "reply_suppressed", person, cmd: handled.command, replies: handled.replies.length, fanout: handled.fanout.length });
      return c.json({ ok: true, live: false, replies: handled.replies.length });
    }

    // The sender's own replies go out before we answer Linq; everyone else's after.
    const onResult = turnLogger(store, deps, started);
    const r = await deliver(sender, handled.replies, { log: deps.log, sleep: deps.sleep, onResult });
    deps.defer(
      (async () => {
        if (handled.fanout.length) await deliver(sender, handled.fanout, { log: deps.log, sleep: deps.sleep, onResult });
        const wait = handled.wakeAt ? handled.wakeAt.getTime() - deps.now().getTime() : Infinity;
        if (wait <= WAKE_WINDOW_MS) {
          await deps.sleep(Math.max(0, wait) + 1500);
          const t = await tickAndDeliver(deps, store, sender, config.linqNumber);
          deps.log({ evt: "wake", person, ...t });
        }
      })(),
    );
    deps.log({ evt: "inbound", person, cmd: handled.command, role: handled.role, service: msg.service, sent: r.sent, failed: r.failed, fanout: handled.fanout.length, ms: Date.now() - started });
    return c.json({ ok: true, sent: r.sent });
  };
}
