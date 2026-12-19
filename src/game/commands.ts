import { normalizeCode } from "./codes.js";

// Deterministic command parser. No LLM: every reply comes from code.
// Never use CANCEL, END or QUIT as commands: Linq treats them as opt-out.

export const DEFAULT_MINUTES = 24 * 60;
export const MIN_MINUTES = 2;
export const MAX_MINUTES = 48 * 60;
export const MAX_NAME = 24;
export const MAX_GIFT = 500;

export type Command =
  | { type: "start" }
  | { type: "demo" }
  | { type: "help" }
  | { type: "new"; minutes: number }
  | { type: "join"; code: string; name: string | undefined }
  | { type: "name"; name: string }
  | { type: "gift"; raw: string }
  | { type: "send" }
  | { type: "status" }
  | { type: "reveal_now" }
  | { type: "result"; force: boolean }
  | { type: "answer"; answer: "YES" | "NO" }
  | { type: "stop" }
  | { type: "invalid"; command: string; problem: string }
  | { type: "unknown" };

// Linq blocks further sends after these exact words; we treat any casing as
// opt-out too (Linq docs: Best Practices → opt-out), plus plain-English asks.
const OPT_OUT = /^(stop|unsubscribe|optout|opt[\s-]?out|cancel|end|quit|stop messaging me|leave me alone)[.!]*$/i;

export function isOptOut(text: string): boolean {
  return OPT_OUT.test(text.trim());
}

/** Cleans a display name: letters, digits, spaces, apostrophes, dots, hyphens. */
export function cleanName(raw: string): string | undefined {
  const name = raw
    .replace(/^\s*(?:i'?m|i am|as|name|is|my name is)\b[\s:,-]*/i, "")
    .replace(/[^\p{L}\p{N}\p{M} '.-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME)
    .trim();
  return name && /[\p{L}\p{N}]/u.test(name) ? name : undefined;
}

/** "10m", "10 min", "2h", "1d", "90" (minutes) → minutes, or undefined. */
export function parseDuration(raw: string): number | undefined {
  const m = raw.trim().toLowerCase().match(/^(\d{1,4})\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)?$/);
  if (!m) return undefined;
  const n = Number(m[1]);
  const unit = m[2] ?? "m";
  if (unit.startsWith("d")) return n * 1440;
  if (unit.startsWith("h")) return n * 60;
  return n;
}

export function parseCommand(text: string): Command {
  const t = text.trim();
  if (!t) return { type: "unknown" };
  if (isOptOut(t)) return { type: "stop" };

  const [firstRaw = ""] = t.split(/\s+/);
  const first = firstRaw.toUpperCase().replace(/[^A-Z0-9?-]/g, "");
  const rest = t.slice(firstRaw.length).trim();
  const whole = t.toUpperCase().replace(/[.!?\s]+$/g, "").replace(/\s+/g, " ");

  if (/^(YES|Y|YEP|YEAH)$/.test(whole)) return { type: "answer", answer: "YES" };
  if (/^(NO|N|NOPE|NAH)$/.test(whole)) return { type: "answer", answer: "NO" };
  if (/^(START|UNSTOP|HI|HELLO|HEY)$/.test(whole)) return { type: "start" };
  if (/^(HELP|MENU|\?|COMMANDS)$/.test(whole)) return { type: "help" };
  if (/^(DEMO|TRY|PLAY|PLAY DEMO|DEMO ROUND)$/.test(whole)) return { type: "demo" };
  if (/^(STATUS|WHO)$/.test(whole)) return { type: "status" };
  if (/^(SEND|WRAP|SEND GIFTS)$/.test(whole)) return { type: "send" };
  if (/^REVEAL( NOW)?$/.test(whole)) return { type: "reveal_now" };
  if (/^RESULTS?$/.test(whole)) return { type: "result", force: false };
  if (/^RESULTS? ANYWAY$/.test(whole)) return { type: "result", force: true };

  if (first === "NEW") {
    if (!rest) return { type: "new", minutes: DEFAULT_MINUTES };
    const minutes = parseDuration(rest);
    if (minutes === undefined || minutes < MIN_MINUTES || minutes > MAX_MINUTES) {
      return { type: "invalid", command: "NEW", problem: "duration" };
    }
    return { type: "new", minutes };
  }

  if (first === "JOIN") {
    const m = rest.match(/^(?:peek[\s-]*)?([a-z0-9]{4})(?![a-z0-9])\s*[,:-]?\s*(.*)$/i);
    const code = m ? normalizeCode(m[1]!) : undefined;
    if (!code) return { type: "invalid", command: "JOIN", problem: "code" };
    return { type: "join", code, name: cleanName(m![2] ?? "") };
  }

  // A bare code ("PEEK-7K2Q Ada") also joins.
  const bare = t.match(/^(peek[\s-]*[a-z0-9]{4})(?![a-z0-9])\s*[,:-]?\s*(.*)$/i);
  if (bare) {
    const code = normalizeCode(bare[1]!);
    if (code) return { type: "join", code, name: cleanName(bare[2] ?? "") };
  }

  if (first === "NAME" || /^CALL ME\b/i.test(t)) {
    const name = cleanName(first === "NAME" ? rest : t.replace(/^call me/i, ""));
    if (!name) return { type: "invalid", command: "NAME", problem: "name" };
    return { type: "name", name };
  }

  if (first === "GIFT") {
    if (!rest) return { type: "invalid", command: "GIFT", problem: "empty" };
    return { type: "gift", raw: rest };
  }

  return { type: "unknown" };
}
