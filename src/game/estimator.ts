// Randomized-response estimator for the dice confession (forced-response
// design, one fair six-sided die rolled privately by each player):
//   rolled 1-2 -> forced YES   (probability 1/3)
//   rolled 3-4 -> forced NO    (probability 1/3)
//   rolled 5-6 -> the truth    (probability 1/3)
// With p = true share who peeked: P(YES) = 1/3 + p/3, so p̂ = 3·(k/n) − 1.
// See docs/MATH.md for the derivation and the worked example.

/** Fewest answers for which Peekless will show any number at all. */
export const MIN_ANSWERS = 3;
/** Below this many answers the result is labelled as a noisy, playful hint. */
export const NOISY_BELOW = 8;

export interface Estimate {
  n: number; // valid YES/NO answers
  k: number; // YES answers
  pHatRaw: number; // 3·(k/n) − 1, unclamped
  pHat: number; // clamped to [0, 1]
  count: number; // round(pHat · n): "about <count> of <n>"
  se: number; // standard error of p̂ (plug-in)
  low: number; // 95% range for p, clamped to [0, 1]
  high: number;
  lowCount: number; // range expressed as people out of n
  highCount: number;
  noisy: boolean; // n < NOISY_BELOW
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Returns null when there are too few answers for an anonymous estimate. */
export function estimate(k: number, n: number): Estimate | null {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || n < 0 || k > n) {
    throw new RangeError(`invalid counts k=${k} n=${n}`);
  }
  if (n < MIN_ANSWERS) return null;
  const pHatRaw = 3 * (k / n) - 1;
  const pHat = clamp01(pHatRaw);
  // Var(p̂) = 9·q(1−q)/n with q = P(YES) = 1/3 + p/3, plugging in the clamped
  // p̂ so the range never collapses to zero width at the edges.
  const q = 1 / 3 + pHat / 3;
  const se = Math.sqrt((9 * q * (1 - q)) / n);
  const low = clamp01(pHat - 1.96 * se);
  const high = clamp01(pHat + 1.96 * se);
  return {
    n,
    k,
    pHatRaw,
    pHat,
    count: Math.round(pHat * n),
    se,
    low,
    high,
    lowCount: Math.floor(low * n),
    highCount: Math.ceil(high * n),
    noisy: n < NOISY_BELOW,
  };
}

export type Answer = "YES" | "NO";

/** The rule every player follows. `die` is 1-6, rolled privately. */
export function diceAnswer(die: number, peeked: boolean): Answer {
  if (!Number.isInteger(die) || die < 1 || die > 6) throw new RangeError(`die must be 1-6, got ${die}`);
  if (die <= 2) return "YES";
  if (die <= 4) return "NO";
  return peeked ? "YES" : "NO";
}

/** Small seeded PRNG (mulberry32) so simulations and tests are reproducible. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Simulates `players` people with true peek rate `p` answering by the dice rule. */
export function simulate(players: number, p: number, seed: number) {
  const rand = seededRandom(seed);
  let peekers = 0;
  let yes = 0;
  for (let i = 0; i < players; i++) {
    const peeked = rand() < p;
    if (peeked) peekers++;
    const die = 1 + Math.floor(rand() * 6);
    if (diceAnswer(die, peeked) === "YES") yes++;
  }
  return { players, peekers, yes, estimate: estimate(yes, players) };
}
