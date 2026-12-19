import type { Estimate } from "./estimator.js";

// Every message Peekless sends, in one place. Keep them crisp: a round should
// finish each step in 2-4 messages. No gendered pronouns for players.

export function fmtMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function fmtLeft(ms: number): string {
  if (ms <= 60_000) return "under a minute";
  return fmtMinutes(Math.ceil(ms / 60_000));
}

export const MENU =
  "🎁 Peekless: the Christmas peeking game.\n" +
  "Each gift hides under iMessage invisible ink. On reveal day, a dice confession tells the group roughly how many peeked, never who.\n\n" +
  "• Host a round: text NEW (24h) or NEW 30m for a quick one\n" +
  "• Got a code? Text JOIN PEEK-XXXX and your name";

export const DICE_RULES =
  "Reveal time! Roll a die in private. Don't tell anyone the result.\n" +
  "- Rolled 1 or 2: reply YES.\n" +
  "- Rolled 3 or 4: reply NO.\n" +
  "- Rolled 5 or 6: reply YES if you peeked, NO if you didn't.\n" +
  "Your answer can't reveal you. Reply YES or NO.\n" +
  "(No die handy? Any dice app works.)";

/** The dice rule in one line, with the reason a YES can't give anyone away. */
export const DICE_RULE_LINE =
  "🎲 Dice rule: 1-2 → YES, 3-4 → NO, 5-6 → the truth. A YES might just be the dice, so it never proves you peeked.";

/** The confession prompt in a DEMO round: the rule sits right in it (v2, @erin). */
export function demoConfession(simulated: number): string {
  return `Reveal time! Roll a die in private (any dice app works) and reply YES or NO.\n${DICE_RULE_LINE}\n(The ${simulated} simulated players have already answered.)`;
}

/** What one roll means. Used by the browser die roller, which never sends the roll anywhere. */
export function rollAdvice(die: number): string {
  if (!Number.isInteger(die) || die < 1 || die > 6) throw new RangeError(`die must be 1-6, got ${die}`);
  if (die <= 2) return `You rolled ${die}: reply YES, whatever you did. The dice made you say it.`;
  if (die <= 4) return `You rolled ${die}: reply NO, whatever you did. The dice made you say it.`;
  return `You rolled ${die}: tell the truth. YES if you peeked, NO if you didn't.`;
}

export function roundOpened(code: string, minutes: number): string {
  return (
    `Round ${code} is open 🎄 Reveal is ${fmtMinutes(minutes)} after you send the gifts.\n\n` +
    `Forward the next message to your players. Then text each gift, one per message:\n` +
    `GIFT Ada: look in the blue tin`
  );
}

export function invite(code: string, botNumber: string | undefined): string {
  return `Join my Peekless round 🎁 Text JOIN ${code} and your name to ${botNumber ?? "this number"}`;
}

export function joined(code: string, name: string, wrap: "ink" | "sealed", named: boolean): string {
  const lines = [`You're in Round ${code} as ${name}.`];
  if (wrap === "ink") lines.push("Your gift arrives wrapped in invisible ink. Peeking is allowed... but the dice will tell.");
  else lines.push("Your phone isn't on iMessage, so there's no ink to peek through: your gift stays sealed until reveal day.");
  if (!named) lines.push("Text NAME and your name so your host knows who you are.");
  return lines.join("\n");
}

export function hostJoined(code: string, name: string, count: number, wrap: "ink" | "sealed"): string {
  const note = wrap === "sealed" ? `\n(${name} isn't on iMessage, so that gift stays sealed until reveal.)` : "";
  return `${name} joined ${code} (${count} player${count === 1 ? "" : "s"}). Send the gift: GIFT ${name}: …${note}`;
}

export function giftProgress(name: string, replaced: boolean, ready: number, total: number, missing: string[]): string {
  const head = `${replaced ? "Replaced" : "Wrapped"} ${name}'s gift ✓ (${ready} of ${total} ready).`;
  if (missing.length === 0) {
    return `${head}\nEveryone has a gift 🎁 Text SEND to deliver them under invisible ink. More people can still join until then.`;
  }
  return `${head} Still missing: ${missing.join(", ")}.`;
}

export function teaser(minutes: number): string {
  return `A gift for you 🎁 Don't peek before reveal day... or do. (Reveal in ${fmtMinutes(minutes)}.)`;
}

export function sealed(minutes: number): string {
  return `Your gift is wrapped and sealed 🎁 Your phone isn't on iMessage, so there's no ink to peek through. It opens on reveal day, in ${fmtMinutes(minutes)}.`;
}

export function sentToHost(count: number, minutes: number, sealedNames: string[]): string {
  const note = sealedNames.length ? `\nNot on iMessage, so sealed until reveal: ${sealedNames.join(", ")}.` : "";
  return `Sent! ${count} gifts are out under invisible ink 🤫 Reveal in ${fmtMinutes(minutes)}, then I'll run the dice confession. STATUS any time, or REVEAL NOW to skip ahead.${note}`;
}

export function revealHost(code: string, count: number): string {
  return `🎲 Reveal time for ${code}. Everyone just got the dice confession. Results when all ${count} answer, or text RESULT.`;
}

/** The unwrapped gift, plus one line on what to do next (v2, @erin). */
export function unwrapped(gift: string, demo = false): string {
  const next = demo
    ? "Next: reply YES or NO by the dice rule above. The simulated players are done, so the result comes right after you."
    : "Next: reply YES or NO by the dice rule above. The group result comes once everyone has answered.";
  return `🎁 Unwrapped! Your gift: ${gift}\n👉 ${next}`;
}

/** Groups up to this size always lead the result with the range (v2, @helenn_szn). */
export const RANGE_FIRST_MAX = 6;

/** Lead with the range when the group is small or the range covers half the group or more. */
export function leadsWithRange(e: Estimate): boolean {
  return e.n <= RANGE_FIRST_MAX || 2 * (e.highCount - e.lowCount) >= e.n;
}

export function resultText(e: Estimate | null, n: number, players: number, forHost = false): string {
  if (!e) {
    return `🎲 Only ${n} answer${n === 1 ? "" : "s"} came in: not enough answers for an anonymous estimate, so there's no number this round. Nobody knows who peeked.`;
  }
  const ofWhom = n === players ? `of ${n}` : `of the ${n} who answered`;
  const nobody = `Nobody knows who.${forHost ? "" : " Did you?"}`;
  if (leadsWithRange(e)) {
    // The range is the honest headline; the point estimate is a secondary best guess.
    const why = e.noisy
      ? `With ${n} answers it's a playful hint, not a verdict: the dice add noise on purpose.`
      : "The dice add noise on purpose, so the range is the honest answer.";
    return `🎲 The dice say anywhere from ${e.lowCount} to ${e.highCount} ${ofWhom} peeked. ${nobody}\n(Best guess: about ${e.count}. ${why})`;
  }
  return `🎲 The dice say about ${e.count} ${ofWhom} peeked. ${nobody}\n(The dice add noise on purpose: anywhere from ${e.lowCount} to ${e.highCount} fits these answers.)`;
}
