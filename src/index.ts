import { createApp } from "./app.js";
import { defaultDeps } from "./server/deps.js";

// Vercel detects Hono when src/index.ts default-exports the app.
const app = createApp(defaultDeps);

export default app;
