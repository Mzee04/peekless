// Local dev server: npm run dev, then open http://localhost:3000
// Without DATABASE_URL it uses in-process Postgres (PGlite), so the page,
// /api/brain and /api/turns work offline. Nothing is sent to Linq locally
// unless LIVE_REPLIES=true and a Linq key are set.
import { serve } from "@hono/node-server";
import { createApp } from "../src/routes.js";
import { defaultDeps } from "../src/server/deps.js";
import { createMemorySql } from "../src/store/pglite.js";
import { Store } from "../src/store/store.js";

const memory = process.env.DATABASE_URL ? undefined : new Store(await createMemorySql());
const app = createApp({
  ...defaultDeps,
  config: () => ({ ...defaultDeps.config(), liveReplies: false }),
  ...(memory ? { store: async () => memory } : {}),
});

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Peekless dev server on http://localhost:${info.port} (${memory ? "in-memory Postgres" : "DATABASE_URL"}, replies off)`);
});
