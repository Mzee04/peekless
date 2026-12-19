import { Hono } from "hono";
import { createApp } from "./routes.js";
import { defaultDeps } from "./server/deps.js";

// Vercel's Hono preset needs this file to import hono and default-export the app.
const app = new Hono();
app.route("/", createApp(defaultDeps));

export default app;
