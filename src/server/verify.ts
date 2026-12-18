import { createHmac, timingSafeEqual } from "node:crypto";

// Standard Webhooks verification, as documented by Linq:
// signed content is `${webhook-id}.${webhook-timestamp}.${rawBody}`, HMAC-SHA256
// keyed with the base64-decoded secret (after stripping "whsec_"), compared in
// constant time against each "v1,<base64>" entry in webhook-signature.

export const REPLAY_TOLERANCE_SECONDS = 300;

export type VerifyResult =
  | { ok: true; webhookId: string; timestamp: number }
  | { ok: false; reason: "missing_headers" | "bad_timestamp" | "stale_timestamp" | "bad_signature" | "no_secret" };

export interface VerifyInput {
  secret: string | undefined;
  headers: { id?: string | null; timestamp?: string | null; signature?: string | null };
  rawBody: string;
  nowSeconds: number;
  toleranceSeconds?: number;
}

function keyBytes(secret: string): Buffer {
  return Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
}

export function signStandardWebhook(secret: string, id: string, timestamp: number, rawBody: string): string {
  const mac = createHmac("sha256", keyBytes(secret)).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
  return `v1,${mac}`;
}

export function verifyStandardWebhook(input: VerifyInput): VerifyResult {
  const { secret, headers, rawBody, nowSeconds } = input;
  if (!secret) return { ok: false, reason: "no_secret" };
  const id = headers.id?.trim();
  const ts = headers.timestamp?.trim();
  const sig = headers.signature?.trim();
  if (!id || !ts || !sig) return { ok: false, reason: "missing_headers" };
  if (!/^\d{1,12}$/.test(ts)) return { ok: false, reason: "bad_timestamp" };
  const timestamp = Number(ts);
  const tolerance = input.toleranceSeconds ?? REPLAY_TOLERANCE_SECONDS;
  // Reject both stale and far-future timestamps (replay guard).
  if (Math.abs(nowSeconds - timestamp) > tolerance) return { ok: false, reason: "stale_timestamp" };

  const expected = Buffer.from(signStandardWebhook(secret, id, timestamp, rawBody).slice(3), "base64");
  for (const entry of sig.split(" ")) {
    if (!entry.startsWith("v1,")) continue;
    const given = Buffer.from(entry.slice(3), "base64");
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      return { ok: true, webhookId: id, timestamp };
    }
  }
  return { ok: false, reason: "bad_signature" };
}
