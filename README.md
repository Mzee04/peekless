# Peekless

Peekless hides each person's Christmas gift under iMessage invisible ink, then uses a dice-roll confession to tell the group roughly how many people peeked, without ever revealing who.

Merry Shipmas 2026 · Main Challenge: Linq · One Text Away · Built by Toyyib Olamilekan

> **Status: M2 done offline; M1 live spike still serving.** https://peekless.vercel.app is up and connected to the Linq number +14045630924, in test mode: START gets a reply, INK sends a test bubble under invisible ink (confirmed blurred on a real iPhone, see [traces/](traces/2026-12-18_m1_ink_spike.md)). The full game engine (rounds, join codes, gifts under ink, lazy reveal, dice confession, results) is built and passes 76 automated tests, but it is **not wired to the live number yet** (that is M3). There are no real users yet. This README only lists numbers that come from real runs or test output.

## How it works (planned for v1)

1. **Host texts START, then NEW.** Peekless replies with a join code like `PEEK-7K2Q`.
2. **Friends text `JOIN PEEK-7K2Q`.** The host sends each person a gift line. Each gift lands in that person's own chat, blurred under iMessage invisible ink. Swipe early if you dare.
3. **Reveal day: the dice confession.** Each player privately rolls a die and replies YES or NO by a fixed rule. The group gets one line back, like "about 2 of 6 peeked". Nobody learns who.

The dice rule (randomized response): roll 1–2 → reply YES, roll 3–4 → reply NO, roll 5–6 → answer truthfully. A YES can always be a forced roll, so a YES never proves you peeked.

## Why this is different

Peekless is not a Secret Santa draw and not a gift wrapper. It is a **peeking game with an anonymous group confession**. Invisible ink is just the temptation. The product is the dice confession: a privacy-preserving group estimate of how many people peeked.

Honest limit: iMessage sends no "revealed" event, so Peekless can never see who swiped. The confession is self-reported by design.

## Run locally

```bash
npm install
npm test
npm run dev   # http://localhost:3000 and http://localhost:3000/api/health
npx tsx scripts/simulate_round.ts             # one SIMULATED round through the real engine
npx tsx scripts/simulate_round.ts --accuracy  # how close the dice estimate lands, by group size
```

Latest test run (M2, Sat 19 Dec 2026): 9 test files, 76 tests passed.

## Commands (text these to the Peekless number)

| Who | Text | What happens |
|---|---|---|
| Anyone | `START` or `HELP` | Menu, or where you are in your round |
| Host | `NEW` / `NEW 30m` | Opens a round (24 h by default; 2 min to 48 h) and gives an invite to forward |
| Player | `JOIN PEEK-7K2Q Ada` | Joins with a name (`NAME Ada` changes it) |
| Host | `GIFT Ada: look in the blue tin` | Sets a gift. Sending it again replaces it. Also `GIFT 2: …` by seat |
| Host | `SEND` | Needs 3+ players and a gift each. Each gift goes out under invisible ink |
| Anyone | `STATUS` | Time left, who's in, how many answered |
| Host | `REVEAL NOW` | Skips to the reveal |
| Player | `YES` / `NO` | Your dice answer. The first one counts |
| Host | `RESULT` | Closes the confession early (`RESULT ANYWAY` with under 3 answers) |
| Anyone | `STOP` | Stops all messages. One goodbye, then silence |

Configuration: copy the names from `.env.example` into `.env.local` (gitignored). Never commit values.

## Docs

- [docs/LINQ_NOTES.md](docs/LINQ_NOTES.md): Linq API facts checked against the live docs, and where they differ from the original brief
- [docs/DECISIONS.md](docs/DECISIONS.md): stack and design choices
- [CHANGELOG.md](CHANGELOG.md): every version, tied to the feedback that caused it
- [docs/MATH.md](docs/MATH.md): the dice math, worked example, and simulation output
- JUDGES.md, docs/USERS.md: written as the milestones land

## License

MIT, see [LICENSE](LICENSE).
