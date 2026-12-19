import { describe, expect, it } from "vitest";
import { fmtLeft, fmtMinutes, resultText } from "../src/game/copy.js";
import { estimate } from "../src/game/estimator.js";

describe("result wording", () => {
  it("matches the brief's wording and adds the range", () => {
    expect(resultText(estimate(3, 6), 6, 6)).toBe(
      "🎲 The dice say about 3 of 6 peeked. Nobody knows who. Did you?\n(6 answers is a small group, so it's a playful hint: the dice allow anywhere from 0 to 6.)",
    );
    expect(resultText(estimate(5, 12), 12, 12)).toBe(
      "🎲 The dice say about 3 of 12 peeked. Nobody knows who. Did you?\n(The dice add noise on purpose: anywhere from 0 to 12 fits these answers.)",
    );
  });

  it("says who answered when some didn't, and gives no number under 3 answers", () => {
    expect(resultText(estimate(1, 3), 3, 5)).toContain("about 0 of the 3 who answered peeked");
    const none = resultText(estimate(1, 2), 2, 5);
    expect(none).toContain("not enough answers for an anonymous estimate");
    expect(none).not.toMatch(/\d+ of/);
  });

  it("formats durations", () => {
    expect(fmtMinutes(10)).toBe("10 min");
    expect(fmtMinutes(90)).toBe("1h 30m");
    expect(fmtMinutes(1440)).toBe("24h");
    expect(fmtLeft(30_000)).toBe("under a minute");
    expect(fmtLeft(61_000)).toBe("2 min");
  });
});
