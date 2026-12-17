// Reads configuration from environment variables. Secrets stay server-side and
// are never logged; only non-secret facts (like whether a key is present) are
// exposed through the public API.
const E164 = /^\+[1-9][0-9]{1,14}$/;

export interface Config {
  linqApiKey: string | undefined;
  linqWebhookSecret: string | undefined;
  linqNumber: string | undefined; // public, E.164
  linqApiBaseUrl: string;
  liveReplies: boolean;
  databaseUrl: string | undefined;
  hashSecret: string | undefined;
  publicBaseUrl: string | undefined;
  tickSecret: string | undefined;
}

function clean(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const number = clean(env.LINQ_NUMBER);
  return {
    linqApiKey: clean(env.LINQ_API_KEY),
    linqWebhookSecret: clean(env.LINQ_WEBHOOK_SECRET),
    linqNumber: number && E164.test(number) ? number : undefined,
    linqApiBaseUrl: clean(env.LINQ_API_BASE_URL) ?? "https://api.linqapp.com/api/partner",
    liveReplies: clean(env.LIVE_REPLIES)?.toLowerCase() === "true",
    databaseUrl: clean(env.DATABASE_URL),
    hashSecret: clean(env.HASH_SECRET),
    publicBaseUrl: clean(env.PUBLIC_BASE_URL),
    tickSecret: clean(env.TICK_SECRET),
  };
}
