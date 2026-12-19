import { describe, expect, it } from "vitest";
import { DICE_RULE_LINE, demoConfession, fmtLeft, fmtMinutes, leadsWithRange, resultText, rollAdvice, unwrapped } from "../src/game/copy.js";
import { diceAnswer, estimate } from "../src/game/estimator.js";

describe("result wording", () => {
  it("small groups lead with the range; the point estimate is a secondary best guess (v2, @helenn_szn)", () => {
    expect(resultText(estimate(3, 6), 6, 6)).toBe(
      "🎲 The dice say anywhere from 0 to 6 of 6 peeked. Nobody knows who. Did you?\n(Best guess: about 3. With 6 answers it's a playful hint, not a verdict: the dice add noise on purpose.)",
    );
    // The review's case: 4 of 4 said YES. v1 led with "about 4 of 4 peeked".
    const allYes = resultText(estimate(4, 4), 4, 4);
    expect(allYes).toMatch(/^🎲 The dice say anywhere from 0 to 4 of 4 peeked\./);
    expect(allYes).not.toContain("about 4 of 4");
    expect(allYes).toContain("Best guess: about 4.");
    for (let n = 3; n <= 6; n++) {
      for (let k = 0; k <= n; k++) expect(leadsWithRange(estimate(k, n)!)).toBe(true);
    }
  });

  it("bigger groups lead with the range while it still covers half the group", () => {
    expect(resultText(estimate(5, 12), 12, 12)).toBe(
      "🎲 The dice say anywhere from 0 to 12 of 12 peeked. Nobody knows who. Did you?\n(Best guess: about 3. The dice add noise on purpose, so the range is the honest answer.)",
    );
    expect(leadsWithRange(estimate(20, 40)!)).toBe(true);
  });

  it("only a narrow range leads with the point estimate", () => {
    const e = estimate(150, 300)!;
    expect(leadsWithRange(e)).toBe(false);
    expect(resultText(e, 300, 300)).toBe(
      `🎲 The dice say about 150 of 300 peeked. Nobody knows who. Did you?\n(The dice add noise on purpose: anywhere from ${e.lowCount} to ${e.highCount} fits these answers.)`,
    );
  });

  it("the host's copy drops the question", () => {
    expect(resultText(estimate(2, 4), 4, 4, true)).toBe(
      "🎲 The dice say anywhere from 0 to 4 of 4 peeked. Nobody knows who.\n(Best guess: about 2. With 4 answers it's a playful hint, not a verdict: the dice add noise on purpose.)",
    );
  });

  it("says who answered when some didn't, and gives no number under 3 answers", () => {
    expect(resultText(estimate(1, 3), 3, 5)).toContain("anywhere from 0 to 3 of the 3 who answered peeked");
    const none = resultText(estimate(1, 2), 2, 5);
    expect(none).toContain("not enough answers for an anonymous estimate");
    expect(none).not.toMatch(/\d+ of/);
  });

  it("the die roller's advice matches the dice rule for every roll (v2, @duc-34)", () => {
    for (let die = 1; die <= 6; die++) {
      const advice = rollAdvice(die);
      expect(advice).toMatch(new RegExp(`^You rolled ${die}: `));
      const forced = diceAnswer(die, true) === diceAnswer(die, false);
      if (forced) expect(advice).toContain(`reply ${diceAnswer(die, true)}, whatever you did`);
      else expect(advice).toContain("tell the truth");
    }
    expect(() => rollAdvice(7)).toThrow(RangeError);
  });

  it("the DEMO confession prompt carries the one-line rule; the unwrap says what's next (v2, @erin)", () => {
    expect(DICE_RULE_LINE).toBe("🎲 Dice rule: 1-2 → YES, 3-4 → NO, 5-6 → the truth. A YES might just be the dice, so it never proves you peeked.");
    expect(DICE_RULE_LINE.includes("\n")).toBe(false);
    expect(demoConfession(3).split("\n")).toEqual([
      "Reveal time! Roll a die in private (any dice app works) and reply YES or NO.",
      DICE_RULE_LINE,
      "(The 3 simulated players have already answered.)",
    ]);
    expect(unwrapped("socks", true)).toBe(
      "🎁 Unwrapped! Your gift: socks\n👉 Next: reply YES or NO by the dice rule above. The simulated players are done, so the result comes right after you.",
    );
    expect(unwrapped("socks").split("\n")[1]).toBe("👉 Next: reply YES or NO by the dice rule above. The group result comes once everyone has answered.");
  });

  it("formats durations", () => {
    expect(fmtMinutes(10)).toBe("10 min");
    expect(fmtMinutes(90)).toBe("1h 30m");
    expect(fmtMinutes(1440)).toBe("24h");
    expect(fmtLeft(30_000)).toBe("under a minute");
    expect(fmtLeft(61_000)).toBe("2 min");
  });
});
