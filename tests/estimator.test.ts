import { describe, expect, it } from "vitest";
import { diceAnswer, estimate, seededRandom, simulate } from "../src/game/estimator.js";

describe("randomized-response estimator", () => {
  it("worked example: n=6, k=3 gives p̂=0.5 and 'about 3 of 6'", () => {
    const e = estimate(3, 6)!;
    expect(e.pHatRaw).toBeCloseTo(0.5, 12);
    expect(e.pHat).toBeCloseTo(0.5, 12);
    expect(e.count).toBe(3);
    // q = 0.5, Var(p̂) = 9·0.25/6 = 0.375, SE ≈ 0.612
    expect(e.se ** 2).toBeCloseTo(0.375, 12);
    expect(e.se).toBeCloseTo(0.6124, 4);
    // The 95% range covers [0, 1]: a playful hint, not a measurement.
    expect(e.low).toBe(0);
    expect(e.high).toBe(1);
    expect(e.noisy).toBe(true);
  });

  it("k=0 gives p̂=−1, clamped to 0", () => {
    const e = estimate(0, 6)!;
    expect(e.pHatRaw).toBe(-1);
    expect(e.pHat).toBe(0);
    expect(e.count).toBe(0);
    expect(e.high).toBeGreaterThan(0); // range never collapses to zero width
  });

  it("k=n gives p̂=2, clamped to 1", () => {
    const e = estimate(6, 6)!;
    expect(e.pHatRaw).toBe(2);
    expect(e.pHat).toBe(1);
    expect(e.count).toBe(6);
    expect(e.low).toBeLessThan(1);
  });

  it("fewer than 3 answers gives no estimate", () => {
    expect(estimate(0, 0)).toBeNull();
    expect(estimate(1, 2)).toBeNull();
    expect(estimate(2, 2)).toBeNull();
    expect(estimate(1, 3)).not.toBeNull();
  });

  it("is labelled noisy below 8 answers", () => {
    expect(estimate(3, 7)!.noisy).toBe(true);
    expect(estimate(3, 8)!.noisy).toBe(false);
  });

  it("rejects impossible counts", () => {
    expect(() => estimate(4, 3)).toThrow(RangeError);
    expect(() => estimate(-1, 3)).toThrow(RangeError);
    expect(() => estimate(1.5, 3)).toThrow(RangeError);
  });

  it("seeded simulation of 100,000 players with p=0.3 recovers p̂ within ±0.01", () => {
    const run = simulate(100_000, 0.3, 20261217);
    const e = run.estimate!;
    expect(Math.abs(e.pHat - 0.3)).toBeLessThan(0.01);
    // And the estimate tracks the simulated truth even more closely.
    expect(Math.abs(e.pHat - run.peekers / run.players)).toBeLessThan(0.01);
  });
});

describe("dice rule", () => {
  it("forces YES on 1-2, NO on 3-4, truth on 5-6", () => {
    for (const peeked of [true, false]) {
      expect(diceAnswer(1, peeked)).toBe("YES");
      expect(diceAnswer(2, peeked)).toBe("YES");
      expect(diceAnswer(3, peeked)).toBe("NO");
      expect(diceAnswer(4, peeked)).toBe("NO");
    }
    expect(diceAnswer(5, true)).toBe("YES");
    expect(diceAnswer(6, true)).toBe("YES");
    expect(diceAnswer(5, false)).toBe("NO");
    expect(diceAnswer(6, false)).toBe("NO");
    expect(() => diceAnswer(7, true)).toThrow(RangeError);
  });

  it("a YES never proves a peek: P(peeked | YES) stays well below 1", () => {
    // Enumerate the six faces through the real rule, then Bayes with a 50% prior.
    const faces = [1, 2, 3, 4, 5, 6];
    const pYes = (peeked: boolean) => faces.filter((d) => diceAnswer(d, peeked) === "YES").length / 6;
    expect(pYes(true)).toBeCloseTo(2 / 3, 12);
    expect(pYes(false)).toBeCloseTo(1 / 3, 12);
    const posterior = (0.5 * pYes(true)) / (0.5 * pYes(true) + 0.5 * pYes(false));
    expect(posterior).toBeCloseTo(2 / 3, 12); // a YES leaves real doubt
    const posteriorNo = (0.5 * (1 - pYes(true))) / (0.5 * (1 - pYes(true)) + 0.5 * (1 - pYes(false)));
    expect(posteriorNo).toBeCloseTo(1 / 3, 12); // and a NO doesn't clear anyone
  });

  it("seeded PRNG is reproducible", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
