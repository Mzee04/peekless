// Local dev server: npm run dev, then open http://localhost:3000
import { serve } from "@hono/node-server";
import app from "../src/index.js";

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Peekless dev server on http://localhost:${info.port}`);
});
