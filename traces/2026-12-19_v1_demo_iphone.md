# v1 live DEMO on a real iPhone (Sat 19 Dec 2026)

Exported from the live database with `scripts/export_trace.ts` (window 2026-12-19T17:50:00Z to 2026-12-19T17:56:00Z, UTC).
Text is redacted on the server: no phone numbers, emails, names, gift text, join codes or YES/NO answers.
"ms after inbound" is the time from Peekless receiving the text to Linq accepting the reply.

Who: Toyyib Olamilekan on his own iPhone (iMessage), texting the live number +14045630924, playing
DEMO with 3 **simulated** players. The gift was sent with Linq's invisible-ink bubble effect; that
effect rendering blurred on this iPhone was confirmed in the M1 spike (traces/2026-12-18_m1_ink_spike.md).

**Bug this trace caught (fixed in v1.0.1):** the demo player's placeholder name is "You", so the
redactor turned every "you" in these messages into "[name]". The texts on the phone said "you"; only
the stored log was over-redacted. Placeholder names (You, Sim …, Player N) are no longer redacted.

Background wake-up (Vercel log, same round): at 17:54:01 the scheduled reveal check ran on time
(reveal time + 1.5 s) and found nothing due, because REVEAL had already been texted.

| Time (UTC) | Since start | Direction | Text (redacted) | ms after inbound |
|---|---|---|---|---|
| 17:52:59 | +0.0s | player → Peekless | DEMO |  |
| 17:52:59 | +0.3s | Peekless → player | 🎲 Demo round: [name] + 3 simulated players ([name], [name], [name]). They're not real people; they answer by themselves.<br>Your gift is next, under invisible ink. Peek if [name] dare. The reveal comes in about a minute, or text REVEAL to go now. | 283 |
| 17:53:00 | +0.4s | Peekless → player | [gift under invisible ink] | 352 |
| 17:53:14 | +14.9s | player → Peekless | REVEAL |  |
| 17:53:14 | +15.0s | Peekless → player | Reveal time! Roll a die in private. Don't tell anyone the result.<br>- Rolled 1 or 2: reply YES.<br>- Rolled 3 or 4: reply NO.<br>- Rolled 5 or 6: reply YES if [name] peeked, NO if [name] didn't.<br>Your answer can't reveal [name]. Reply YES or NO.<br>(No die handy? Any dice app works.)<br>(The 3 simulated players have already answered.) | 178 |
| 17:53:14 | +15.1s | Peekless → player | 🎁 Unwrapped! Your gift: [gift] | 230 |
| 17:53:36 | +37.0s | player → Peekless | [confession answer] |  |
| 17:53:36 | +37.1s | Peekless → player | Locked in 🎲 That's everyone. Here's what the dice say: | 171 |
| 17:53:36 | +37.2s | Peekless → player | 🎲 The dice say about 2 of 4 peeked. Nobody knows who. Did [name]?<br>(4 answers is a small group, so it's a playful hint: the dice allow anywhere from 0 to 4.)<br>(Demo: 3 of the 4 players were simulated.) Text NEW to host a real round with friends. | 234 |

Turns: 9 (3 in, 6 out).
Reply time: min 171 ms, median 234 ms, max 352 ms (6 messages).
