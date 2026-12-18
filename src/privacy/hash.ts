import { createHmac } from "node:crypto";

// Hashed person ids: "u_" + 24 hex chars of HMAC-SHA256(HASH_SECRET, handle).
// Raw handles (phone numbers, Apple ID emails) never leave the server and are
// never logged; everything public or logged uses this id instead.

export function normalizeHandle(handle: string): string {
  const h = handle.trim();
  if (h.includes("@")) return h.toLowerCase();
  const digits = h.replace(/[^\d+]/g, "");
  return digits.startsWith("+") ? digits : `+${digits}`;
}

export function hashPersonId(handle: string, secret: string): string {
  if (!secret) throw new Error("HASH_SECRET is required to hash person ids");
  const mac = createHmac("sha256", secret).update(normalizeHandle(handle)).digest("hex");
  return `u_${mac.slice(0, 24)}`;
}
