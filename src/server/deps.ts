import { waitUntil } from "@vercel/functions";
import { loadConfig, type Config } from "../config.js";
import { LinqClient } from "../linq/client.js";
import { getPgStore } from "../store/pg.js";
import type { Store } from "../store/store.js";
import type { Sender } from "./deliver.js";

// Everything the HTTP layer needs from the outside world, injectable for tests.
export interface AppDeps {
  config: () => Config;
  store: (config: Config) => Promise<Store | undefined>;
  sender: (config: Config) => Sender | undefined;
  now: () => Date;
  log: (entry: Record<string, unknown>) => void;
  /** Keep work running after the response is sent (Vercel waitUntil). */
  defer: (work: Promise<unknown>) => void;
  sleep: (ms: number) => Promise<void>;
}

const log = (entry: Record<string, unknown>) => console.log(JSON.stringify(entry));

export const defaultDeps: AppDeps = {
  config: () => loadConfig(),
  store: async (config) => (config.databaseUrl ? getPgStore(config.databaseUrl) : undefined),
  sender: (config) => (config.linqApiKey ? new LinqClient({ apiKey: config.linqApiKey, baseUrl: config.linqApiBaseUrl }) : undefined),
  now: () => new Date(),
  // Structured, PII-free logs only: hashed ids and command types, never handles or message text.
  log,
  defer: (work) => {
    const safe = work.catch((e: unknown) => log({ evt: "background_error", error: (e as Error)?.name ?? "unknown" }));
    try {
      waitUntil(safe);
    } catch {
      // Outside Vercel the promise simply runs on.
    }
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};
