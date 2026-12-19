import type { Command } from "../game/commands.js";

// Redaction for anything that leaves the server in readable form (the public
// 5-turn mirror at GET /api/turns, logs, traces). Removes phone numbers,
// emails, player names, gift text, join codes and confession answers.

export interface Sensitive {
  names?: string[];
  gifts?: string[];
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const PHONE = /\+?\d[\d\s().-]{6,}\d/g;
const CODE = /PEEK[\s-]*[A-Z0-9]{4}(?![A-Z0-9])/gi;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redact(text: string, sensitive: Sensitive = {}): string {
  let out = text;
  const gifts = (sensitive.gifts ?? []).filter((g) => g && g.trim().length > 0).sort((a, b) => b.length - a.length);
  for (const g of gifts) out = out.replace(new RegExp(escape(g.trim()), "gi"), "[gift]");
  out = out.replace(EMAIL, "[email]").replace(PHONE, "[phone]").replace(CODE, "PEEK-••••");
  const names = (sensitive.names ?? []).filter((n) => n && n.trim().length > 0).sort((a, b) => b.length - a.length);
  for (const n of names) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(n.trim())}(?![\\p{L}\\p{N}])`, "giu"), "[name]");
  }
  return out;
}

/** Log text for an inbound message, built from what the parser understood. */
export function inboundLogText(cmd: Command, raw: string, _sensitive: Sensitive = {}): string {
  switch (cmd.type) {
    case "join":
      return cmd.name ? "JOIN PEEK-•••• [name]" : "JOIN PEEK-••••";
    case "name":
      return "NAME [name]";
    case "gift":
      return "GIFT [name]: [gift]";
    case "answer":
      return "[confession answer]";
    case "stop":
      return "[opt-out]";
    case "new":
      return raw.trim().toUpperCase().slice(0, 16);
    case "unknown":
      // Free text can hold names we can't know about, so it is never logged.
      return "[other text]";
    case "invalid":
      return `${cmd.command} [not understood]`;
    default:
      return raw.trim().toUpperCase().replace(/\s+/g, " ").slice(0, 24);
  }
}
