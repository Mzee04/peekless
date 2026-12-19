# Peekless: guide for judges

Peekless hides each person's Christmas gift under iMessage invisible ink, then uses a dice-roll confession to tell the group roughly how many people peeked, without ever revealing who.

Merry Shipmas 2026 · Main Challenge: Linq · One Text Away · Built by Toyyib Olamilekan

- **Text:** +14045630924 (iMessage). `START` for the menu, `DEMO` to play alone.
- **Companion page:** https://peekless.vercel.app
- **Code:** https://github.com/Mzee04/peekless (tags `v1`, `v2`)

## The 6-minute path

| # | Do this | Time | You should see |
|---|---|---|---|
| 1 | Open https://peekless.vercel.app | 30 s | The pitch, a blue **Text START** button and a **Play solo: text DEMO** button above the fold, the number, and a QR code on desktop. |
| 2 | On an iPhone, text `DEMO` to +14045630924 (or tap the DEMO button) | 30 s | Within a second: a demo intro naming 3 **simulated** players (Sim Ada, Sim Ben, Sim Chidi), then a gift bubble **blurred under invisible ink**. |
| 3 | Swipe the blurred bubble, or don't | 10 s | The gift appears. Peekless can't see that you swiped. Nobody can. |
| 4 | Text `REVEAL` (or wait about a minute) | 20 s | The confession prompt with the one-line dice rule and why a YES never proves you peeked, then your gift in clear with **confetti** and a "👉 Next:" line. |
| 5 | Roll a die in private and reply `YES` or `NO` by the rule | 30 s | "Locked in", then the group result, which leads with the range: "🎲 The dice say anywhere from 0 to 4 of 4 peeked. Nobody knows who. Did you?", then "Best guess: about X" and a note that 3 of the 4 players were simulated. |
| 6 | No iPhone? On the page, scroll to **Try it here** and tap DEMO → REVEAL → **🎲 Roll a die** → the highlighted YES or NO | 1 min | The same game engine via `POST /api/brain`, in a separate sandbox. Ink shows as a blurred [wrapped] bubble: tap to peek. The die shows your roll and what to reply; the roll never leaves your browser. |
| 7 | Open https://peekless.vercel.app/api/turns | 20 s | The last 5 turns on the number (probably yours), redacted: commands kept, YES/NO shown as `[confession answer]`, gifts as `[gift]` or `[gift under invisible ink]`. |
| 8 | Skim [CHANGELOG.md](CHANGELOG.md) and [docs/MATH.md](docs/MATH.md) | 2 min | Each version tied to the feedback that caused it; the dice math, worked example and simulation output. |

**The real game with friends** (3+ phones): the host texts `NEW 10m`, forwards the invite, each friend texts `JOIN PEEK-XXXX Name`, the host texts `GIFT Name: …` for each, then `SEND`. Every gift arrives under ink in that person's own chat; 10 minutes later the confession starts.

## v2 changes from Merry Shipmas peer reviews (@duc-34, @helenn_szn, @erin)

Three peer reviews of v1 came in on Merry Shipmas. Each one changed the game, in its own commit (details in [CHANGELOG.md](CHANGELOG.md)):

| Feedback | Change in v2 |
|---|---|
| @duc-34, @helenn_szn: you need a real die to test the browser DEMO | A one-tap **🎲 Roll a die** button in the browser tester: a fair 1–6 from the browser's crypto random generator, the face, what that roll means (forced YES, forced NO, or tell the truth), and the chip to tap highlighted. The roll stays in your browser: it is never sent, stored or logged. |
| @helenn_szn: "about 4 of 4 peeked" sounds like everyone got caught when the range is 0–4 | Results now **lead with the range** for groups of 6 or fewer, or whenever the range covers half the group or more: "anywhere from 0 to 4 of 4 peeked", then "Best guess: about 4" as a secondary line. Only a narrow range (a big group) leads with "about X of N". |
| @erin: you have to type HELP to see why an honest answer is still deniable, and it's unclear what to do after REVEAL | The DEMO confession prompt carries the **one-line dice rule** and the reason: "A YES might just be the dice, so it never proves you peeked." The unwrapped gift ends with one **"👉 Next:"** line, for real rounds too. |

The Linq flow is unchanged: the same messages, in the same order, with the same effects and idempotency keys, and no extra sends. Only the wording changed. Peer reviewers are builders, so they are not counted in [docs/USERS.md](docs/USERS.md).

## Judging map

| Weight | What's judged | Where to look |
|---|---|---|
| 40% | **Moved**: shipped early and improved from feedback | [CHANGELOG.md](CHANGELOG.md) (feedback → change per version), git tags `v1` → `v2` (v2 = the three peer reviews above), the commit history, [docs/DECISIONS.md](docs/DECISIONS.md) |
| 20% | **Works**: live, not a mock | The number, the page, [/api/health](https://peekless.vercel.app/api/health), [/api/turns](https://peekless.vercel.app/api/turns), the traces below, [CI runs](https://github.com/Mzee04/peekless/actions/workflows/ci.yml) |
| 20% | **Real users** | [docs/USERS.md](docs/USERS.md) |
| 20% | **Memorable** | The dice confession: an honest, private group answer to "who peeked?" ([docs/MATH.md](docs/MATH.md)) |

## Linq features used, and why

| Feature | How Peekless uses it | Why |
|---|---|---|
| **Invisible ink** (bubble effect `invisible`) | Every gift is sent with `effect: { type: "bubble", name: "invisible" }` | It's the temptation the game is built on: the gift is right there, one swipe away. |
| **Screen effect** (`confetti`) | The unwrapped gift at reveal | The payoff moment. |
| **1:1 private chats** | Each player gets their gift, the dice rules and their answer in their own chat with the number | The confession only protects people if nobody sees anyone else's answer. |
| **Webhooks** (`message.received`) | Standard Webhooks signatures, a 300-second replay guard, `event_id` dedupe stored in Postgres | At-least-once delivery without double moves, even across server instances. |
| **Idempotency keys** | A deterministic key per round, message type and person (per inbound event for direct replies) | A retry after a 429 or 5xx never sends a gift twice. |
| **Inbound `service`** | iMessage players get ink; SMS players get a sealed gift that opens at reveal | Free and current; the capability check is limited to 1 call per 10 seconds. |
| **Opt-out handling** | STOP gets one courtesy reply (`override_optout`), then silence until START. CANCEL, END and QUIT are never commands. | Linq blocks sends after opt-out words; Peekless respects that. |

## Proof it runs (every figure from a real run or a test)

- **[traces/2026-12-19_v1_demo_iphone.md](traces/2026-12-19_v1_demo_iphone.md)**: a full DEMO round on a real iPhone against the live number, exported from the live database. Peekless replied 171–352 ms after each text (median 234 ms, 6 messages). The trace also shows a redaction bug it caught, fixed in v1.0.1.
- **[traces/2026-12-18_m1_ink_spike.md](traces/2026-12-18_m1_ink_spike.md)**: the first live test. Invisible ink confirmed blurred on a real iPhone and revealed on swipe; replies 0.51–1.16 s after each text.
- **Tests:** 91 automated tests in v2 (estimator, parser, result wording, redaction, the round engine, webhook security, endpoints, the page), run locally and in [GitHub Actions](https://github.com/Mzee04/peekless/actions/workflows/ci.yml).
- **The math checks out:** 100,000 simulated players with a true peek rate of 0.3 give p̂ = 0.2986 ([docs/MATH.md](docs/MATH.md)).

## Privacy, by design

- Phone numbers and Apple IDs never leave the server: people are keyed by an HMAC hash.
- Peekless stores **no per-person answer**. It marks that you answered and adds one to the round's YES or NO total; that's all.
- Gift text is deleted when a round ends.
- Everything public (`/api/turns`, logs, traces) has names, numbers, emails, gift text, join codes and YES/NO answers removed. Free text people type is logged only as `[other text]`.

## Honest limits

- **No reveal detection.** iMessage sends no event when someone swipes the ink, so Peekless can never see who peeked. The confession is self-reported by design; the dice make honesty safe.
- **Small groups are noisy.** The noise that protects people also blurs the count. In simulation, "about X" is off by 1.24 people on average with 4 players and 1.93 with 6, so small-group results lead with the range (v2) and the page calls it a hint ([docs/MATH.md](docs/MATH.md)).
- **Ink is iMessage-only.** SMS and Android players get a sealed gift instead.
- **DEMO players are simulated.** They're labeled in every message, and demo rounds are counted separately from real ones.
- **Sandbox rules.** Linq's sandbox needs each person to text first, so everyone starts with JOIN, START or DEMO.
- **Timers.** Vercel Hobby cron runs once a day, so rounds move on lazily on every text, through a background wake-up for short rounds, and through a GitHub Actions call to `/api/tick` every 5 minutes.

## How it's built

Hono on Node 24 / TypeScript on Vercel, Neon Postgres, no LLM: replies come from a deterministic command parser and a round state machine (lobby → wrapped → confession → done). Every state change is one atomic SQL statement, so a reveal or a result fires exactly once even if two requests race. Linq is called with plain `fetch`. Details: [docs/DECISIONS.md](docs/DECISIONS.md) and [docs/LINQ_NOTES.md](docs/LINQ_NOTES.md).
