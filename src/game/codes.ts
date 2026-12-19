import { randomInt } from "node:crypto";

// Join codes look like PEEK-7K2Q. The alphabet drops look-alikes (0/O, 1/I/L)
// so codes survive being read aloud or retyped: 31^4 ≈ 923k codes.
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_PREFIX = "PEEK-";

export function generateCode(rand: (max: number) => number = randomInt): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return CODE_PREFIX + s;
}

/** Accepts "PEEK-7K2Q", "peek 7k2q", "peek7k2q" or "7K2Q"; returns "PEEK-7K2Q" or undefined. */
export function normalizeCode(input: string): string | undefined {
  const m = input.trim().toUpperCase().match(/^(?:PEEK[\s-]*)?([A-Z0-9]{4})$/);
  if (!m) return undefined;
  const body = m[1]!;
  if ([...body].some((ch) => !CODE_ALPHABET.includes(ch))) return undefined;
  return CODE_PREFIX + body;
}

/** For public views: "PEEK-••••" so nobody can join a live round from the mirror. */
export function maskCode(code: string): string {
  return code.startsWith(CODE_PREFIX) ? `${CODE_PREFIX}••••` : "••••";
}
