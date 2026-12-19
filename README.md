# Peekless

Peekless hides each person's Christmas gift under iMessage invisible ink, then uses a dice-roll confession to tell the group roughly how many people peeked, without ever revealing who.

Merry Shipmas 2026 · Main Challenge: Linq · One Text Away · Built by Toyyib Olamilekan

> **Status: v2 live (Sat 19 Dec 2026)**, with changes from three Merry Shipmas peer reviews ([CHANGELOG](CHANGELOG.md#v200-sat-19-dec-2026-changes-from-merry-shipmas-peer-reviews)). Text **START** to **+14045630924** on iMessage, or **DEMO** to play a 1-minute round alone with 3 simulated players. Companion page and browser tester: **https://peekless.vercel.app**. The full game runs on the live Linq number: rounds, join codes, gifts under invisible ink (confirmed on a real iPhone, see [traces/](traces/2026-12-18_m1_ink_spike.md)), reveal, dice confession, results. Checked end to end on a real iPhone at 17:53 UTC: replies landed 171–352 ms after each text ([trace](traces/2026-12-19_v1_demo_iphone.md)). No outside users yet. This README only lists numbers that come from real runs or test output.

## How it works

1. **Host texts START, then NEW.** Peekless replies with a join code like `PEEK-7K2Q`.
2. **Friends text `JOIN PEEK-7K2Q`.** The host sends each person a gift line. Each gift lands in that person's own chat, blurred under iMessage invisible ink. Swipe early if you dare.
3. **Reveal day: the dice confession.** Each player privately rolls a die and replies YES or NO by a fixed rule. The group gets one line back with a range and a best guess, like "anywhere from 0 to 6 of 6 peeked (best guess: about 3)". Nobody learns who.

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

Latest test run (v2.0.0, Sat 19 Dec 2026): 9 test files, 91 tests passed, locally and in [GitHub Actions CI](https://github.com/Mzee04/peekless/actions/workflows/ci.yml).

## Commands (text these to the Peekless number)

| Who | Text | What happens |
|---|---|---|
| Anyone | `START` or `HELP` | Menu, or where you are in your round |
| Anyone | `DEMO` | A 1-minute solo round with 3 simulated players (labeled as simulated) |
| Host | `NEW` / `NEW 30m` | Opens a round (24 h by default; 2 min to 48 h) and gives an invite to forward |
| Player | `JOIN PEEK-7K2Q Ada` | Joins with a name (`NAME Ada` changes it) |
| Host | `GIFT Ada: look in the blue tin` | Sets a gift. Sending it again replaces it. Also `GIFT 2: …` by seat |
| Host | `SEND` | Needs 3+ players and a gift each. Each gift goes out under invisible ink |
| Anyone | `STATUS` | Time left, who's in, how many answered |
| Host | `REVEAL NOW` | Skips to the reveal |
| Player | `YES` / `NO` | Your dice answer. The first one counts |
| Host | `RESULT` | Closes the confession early (`RESULT ANYWAY` with under 3 answers) |
| Anyone | `STOP` | Stops all messages. One goodbye, then silence until you text `START` |

## Endpoints

| Path | What it does |
|---|---|
| `GET /` | Companion page: Text START / DEMO buttons, QR code, rules, browser tester, live counts |
| `GET /api/health` | Status JSON: version, number, whether Linq and the database are connected |
| `GET /api/turns` | Last 5 turns on the live number, redacted (no numbers, emails, names, gifts, codes or answers) |
| `GET /api/stats` | Counts of real rounds and players on the live number |
| `POST /api/brain` | `{ session_id, text }` → the replies the number would send, from the same engine, in a separate web sandbox |
| `POST /api/tick` | Reveals and closes due rounds (needs `TICK_SECRET`; called every 5 minutes by GitHub Actions) |
| `POST /api/linq/webhook` | Linq's signed webhook |

Configuration: copy the names from `.env.example` into `.env.local` (gitignored). Never commit values.

## Docs

- [docs/LINQ_NOTES.md](docs/LINQ_NOTES.md): Linq API facts checked against the live docs, and where they differ from the original brief
- [docs/DECISIONS.md](docs/DECISIONS.md): stack and design choices
- [CHANGELOG.md](CHANGELOG.md): every version, tied to the feedback that caused it
- [docs/MATH.md](docs/MATH.md): the dice math, worked example, and simulation output
- [JUDGES.md](JUDGES.md): a 6-minute path for judges, the judging map, Linq features used, proofs and honest limits
- [docs/USERS.md](docs/USERS.md): real outside users, with permission
- [traces/](traces/): redacted runs on the live number

## License

MIT, see [LICENSE](LICENSE).
