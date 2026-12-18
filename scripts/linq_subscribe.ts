// Creates the Linq webhook subscription for Peekless and saves the signing
// secret into .env.local WITHOUT printing it (Linq returns it only once).
//
//   npx tsx --env-file=.env.local scripts/linq_subscribe.ts https://peekless.vercel.app
//
// Refuses to create a duplicate if a subscription already targets the URL.
import { readFileSync, writeFileSync } from "node:fs";
import { LinqClient } from "../src/linq/client.js";

const base = process.argv[2]?.replace(/\/+$/, "");
const apiKey = process.env.LINQ_API_KEY;
const number = process.env.LINQ_NUMBER;
if (!base?.startsWith("https://") || !apiKey || !number) {
  console.error("usage: LINQ_API_KEY and LINQ_NUMBER in env; arg: https://<deployment>");
  process.exit(1);
}
const target = `${base}/api/linq/webhook?version=2026-02-03`;
const events = ["message.received", "message.delivered", "message.failed", "phone_number.status_updated"];
const client = new LinqClient({ apiKey });

const existing = await client.listWebhookSubscriptions();
const subs: any[] = existing.json?.subscriptions ?? [];
const already = subs.find((s) => typeof s.target_url === "string" && s.target_url.startsWith(`${base}/api/linq/webhook`));
if (already) {
  console.log(`A subscription already targets this URL (id ${already.id}). Not creating another.`);
  process.exit(0);
}

const res = await client.createWebhookSubscription(target, events, [number]);
if (res.status < 200 || res.status >= 300) {
  console.error(`Create failed: HTTP ${res.status} ${JSON.stringify(res.json?.error ?? {})}`);
  process.exit(1);
}
const secret: unknown = res.json?.signing_secret;
if (typeof secret !== "string" || !secret.startsWith("whsec_")) {
  console.error(`Created subscription ${res.json?.id}, but no whsec_ signing_secret came back. Fields: ${Object.keys(res.json ?? {}).join(", ")}`);
  process.exit(1);
}

const envPath = new URL("../.env.local", import.meta.url);
const lines = readFileSync(envPath, "utf8").split("\n").filter((l) => !l.startsWith("LINQ_WEBHOOK_SECRET="));
lines.splice(1, 0, `LINQ_WEBHOOK_SECRET=${secret}`);
writeFileSync(envPath, lines.join("\n"), { mode: 0o600 });

console.log(`Created subscription ${res.json.id}`);
console.log(`  target: ${target}`);
console.log(`  events: ${events.join(", ")}`);
console.log(`  signing secret saved to .env.local (not printed)`);
