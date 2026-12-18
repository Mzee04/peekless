import { Hono } from "hono";
import { loadConfig } from "./config.js";
import { APP_NAME, VERSION } from "./pitch.js";
import { createWebhookHandler } from "./server/webhook.js";
import { renderHome } from "./web/page.js";

// Vercel detects Hono when src/index.ts default-exports the app.
const app = new Hono();

app.get("/", (c) => {
  const config = loadConfig();
  return c.html(renderHome({ linqNumber: config.linqNumber }));
});

app.get("/api/health", (c) => {
  const config = loadConfig();
  return c.json({
    ok: true,
    app: APP_NAME,
    version: VERSION,
    linq_number: config.linqNumber ?? null,
    linq_configured: Boolean(config.linqApiKey && config.linqWebhookSecret),
    live_replies: config.liveReplies,
    time: new Date().toISOString(),
  });
});

// Linq webhook (Standard Webhooks signed). Subscription URL pins
// ?version=2026-02-03; the query string does not affect routing.
app.post("/api/linq/webhook", createWebhookHandler());

export default app;
