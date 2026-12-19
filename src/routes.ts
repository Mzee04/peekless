// Builds the Hono app (routes). Not named app.ts: Vercel's Hono preset would
// pick that file as the entry point instead of src/index.ts.

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { handleInbound } from "./game/engine.js";
import { APP_NAME, VERSION } from "./pitch.js";
import type { AppDeps } from "./server/deps.js";
import { createWebhookHandler, tickAndDeliver } from "./server/webhook.js";
import type { Store } from "./store/store.js";
import { qrSvg, renderHome } from "./web/page.js";

const SESSION = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_TEXT = 600;

function sameSecret(given: string | undefined, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export function createApp(deps: AppDeps) {
  const app = new Hono();

  const storeOrNull = async (): Promise<Store | undefined> => {
    try {
      return await deps.store(deps.config());
    } catch (e) {
      deps.log({ evt: "db_error", error: (e as Error)?.name });
      return undefined;
    }
  };

  app.get("/", async (c) => {
    const config = deps.config();
    const store = await storeOrNull();
    const stats = store ? await store.stats("live").catch(() => undefined) : undefined;
    const qr = config.linqNumber ? await qrSvg(`sms:${config.linqNumber}?&body=START`).catch(() => undefined) : undefined;
    return c.html(renderHome({ linqNumber: config.linqNumber, stats, qr }));
  });

  app.get("/api/health", async (c) => {
    const config = deps.config();
    let database = "not_configured";
    if (config.databaseUrl) {
      const store = await storeOrNull();
      database = store && (await store.sql.query("select 1").then(() => true, () => false)) ? "ok" : "error";
    }
    return c.json({
      ok: true,
      app: APP_NAME,
      version: VERSION,
      linq_number: config.linqNumber ?? null,
      linq_configured: Boolean(config.linqApiKey && config.linqWebhookSecret),
      live_replies: config.liveReplies,
      database,
      time: deps.now().toISOString(),
    });
  });

  // Linq webhook (Standard Webhooks signed). The subscription URL pins
  // ?version=2026-02-03; the query string doesn't affect routing.
  app.post("/api/linq/webhook", createWebhookHandler(deps));

  // The last 5 turns on the live number, redacted: no phone numbers, emails,
  // names, gift text, join codes or confession answers.
  app.get("/api/turns", async (c) => {
    c.header("cache-control", "no-store");
    const store = await storeOrNull();
    if (!store) return c.json({ ok: false, error: "no_database", turns: [] }, 503);
    const rows = await store.recentTurns("live", 5);
    return c.json({
      ok: true,
      note: "Real turns on the Peekless number, newest first. Names, numbers, emails, gift text, join codes and YES/NO answers are redacted.",
      turns: rows.map((t) => ({
        at: new Date(t.at).toISOString(),
        direction: t.direction === "in" ? "to Peekless" : "from Peekless",
        role: t.role,
        text: t.text,
        ...(t.latency_ms !== null ? { latency_ms: t.latency_ms } : {}),
      })),
    });
  });

  // Redacted turns in a time window, for committed run traces (scripts/export_trace.ts).
  // Same redacted text as /api/turns, behind TICK_SECRET so the full history isn't public.
  app.get("/api/trace", async (c) => {
    c.header("cache-control", "no-store");
    const config = deps.config();
    const token = c.req.header("authorization")?.replace(/^Bearer\s+/i, "");
    if (!sameSecret(token, config.tickSecret)) return c.json({ ok: false, error: "unauthorized" }, 401);
    const since = new Date(c.req.query("since") ?? "");
    const until = new Date(c.req.query("until") ?? deps.now().toISOString());
    if (Number.isNaN(since.getTime()) || Number.isNaN(until.getTime())) return c.json({ ok: false, error: "since and until must be ISO times" }, 400);
    const store = await storeOrNull();
    if (!store) return c.json({ ok: false, error: "no_database" }, 503);
    const rows = await store.turnsBetween("live", since, until);
    return c.json({
      ok: true,
      turns: rows.map((t) => ({ at: new Date(t.at).toISOString(), direction: t.direction, role: t.role, text: t.text, latency_ms: t.latency_ms })),
    });
  });

  // Aggregates only: counts of real rounds on the live number.
  app.get("/api/stats", async (c) => {
    c.header("cache-control", "no-store");
    const store = await storeOrNull();
    if (!store) return c.json({ ok: false, error: "no_database" }, 503);
    return c.json({ ok: true, live: await store.stats("live") });
  });

  // Backstop timer (GitHub Actions every few minutes): reveal and close due rounds.
  app.post("/api/tick", async (c) => {
    const config = deps.config();
    const token = c.req.header("authorization")?.replace(/^Bearer\s+/i, "");
    if (!sameSecret(token, config.tickSecret)) return c.json({ ok: false, error: "unauthorized" }, 401);
    const store = await storeOrNull();
    if (!store) return c.json({ ok: false, error: "no_database" }, 503);
    const sender = config.liveReplies ? deps.sender(config) : undefined;
    const result = await tickAndDeliver(deps, store, sender, config.linqNumber);
    deps.log({ evt: "tick", ...result });
    return c.json({ ok: true, ...result });
  });

  // Web tester for judges without an iPhone: the real game logic, in a
  // separate "web" realm that never touches live rounds or the Linq number.
  app.post("/api/brain", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { session_id?: unknown; text?: unknown };
    const session = typeof body.session_id === "string" ? body.session_id : "";
    const text = typeof body.text === "string" ? body.text.slice(0, MAX_TEXT) : "";
    if (!SESSION.test(session)) return c.json({ ok: false, error: "session_id must be 8-64 letters, digits, - or _" }, 400);
    if (!text.trim()) return c.json({ ok: false, error: "text is required" }, 400);
    const config = deps.config();
    const store = await storeOrNull();
    if (!store) return c.json({ ok: false, error: "no_database" }, 503);
    const secret = config.hashSecret ?? "peekless-web";
    const personId = `w_${createHmac("sha256", secret).update(`web:${session}`).digest("hex").slice(0, 24)}`;
    const started = Date.now();
    const handled = await handleInbound(
      { store, realm: "web", now: deps.now(), botNumber: config.linqNumber },
      { personId, chatId: `web_${personId}`, service: "iMessage", text },
      `web-${randomUUID()}`,
    );
    const mine = [...handled.replies, ...handled.fanout].filter((o) => o.personId === personId);
    return c.json({
      ok: true,
      note: "Same game logic as the iMessage number. Invisible ink only shows on iPhone. Here the gift is shown as [wrapped]: tap it to peek.",
      replies: mine.map((o) => ({
        text: o.text,
        kind: o.kind,
        ink: o.effect?.name === "invisible",
        ...(o.effect ? { effect: `${o.effect.type}/${o.effect.name}` } : {}),
      })),
      ...(handled.wakeAt ? { reveal_at: handled.wakeAt.toISOString() } : {}),
      ms: Date.now() - started,
    });
  });

  return app;
}
