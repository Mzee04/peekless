import { CONFETTI, INVISIBLE_INK, type ChatMessageInput } from "../linq/client.js";

// M1 spike brain: proves the live thread works (START gets a reply) and that
// invisible ink and confetti render on a real iPhone. The full game engine
// replaces this in M3. Replies are honest about being a test.

// Linq blocks further sends after these exact words; we also treat any casing
// as opt-out and stay silent (docs: Best Practices → opt-out).
const OPT_OUT = /^(stop|unsubscribe|optout|opt[\s-]?out|cancel|end|quit)[.!]*$/i;

export function isOptOut(text: string): boolean {
  return OPT_OUT.test(text.trim());
}

export function spikeReplies(text: string, service: string): Omit<ChatMessageInput, "idempotencyKey">[] {
  const t = text.trim();
  if (isOptOut(t)) return [];
  const word = t.toUpperCase().replace(/[^A-Z ]/g, "").trim();
  const onIMessage = service === "iMessage";

  if (word === "START" || word === "HELP" || word === "HI" || word === "HELLO") {
    return [
      {
        text:
          "🎁 Peekless: a Christmas peeking game. Gifts hide under iMessage invisible ink; dice tell the group how many peeked, never who.\n\n" +
          "Test mode right now. Text INK to get a test gift under invisible ink, or CONFETTI to test the reveal effect.",
      },
    ];
  }
  if (word === "INK") {
    if (!onIMessage) {
      return [{ text: `Your phone is on ${service}, not iMessage, so invisible ink can't show here. Peekless keeps gifts sealed for you instead.` }];
    }
    return [
      { text: "Test gift incoming 🎁 It should look blurred. Swipe it to peek." },
      { text: "You peeked! This line was hidden under iMessage invisible ink. 🤫", effect: INVISIBLE_INK },
    ];
  }
  if (word === "CONFETTI") {
    return [{ text: "🎉 Reveal test: this is the effect your unwrapped gift will arrive with.", effect: CONFETTI }];
  }
  return [{ text: "Peekless is in test mode. Text INK to try invisible ink, or CONFETTI for the reveal effect." }];
}
