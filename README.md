# Peekless

Peekless hides each person's Christmas gift under iMessage invisible ink, then uses a dice-roll confession to tell the group roughly how many people peeked, without ever revealing who.

Merry Shipmas 2026 · Main Challenge: Linq · One Text Away · Built by Toyyib Olamilekan

> **Status: M1 live spike.** https://peekless.vercel.app is up and connected to the Linq number +14045630924, in test mode: START gets a reply, INK sends a test bubble under invisible ink (confirmed blurred on a real iPhone, see [traces/](traces/2026-12-18_m1_ink_spike.md)). The game itself (rounds, gifts, dice confession) is not live yet, and there are no real users yet. This README only lists numbers that come from real runs or test output.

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
```

Configuration: copy the names from `.env.example` into `.env.local` (gitignored). Never commit values.

## Docs

- [docs/LINQ_NOTES.md](docs/LINQ_NOTES.md): Linq API facts checked against the live docs, and where they differ from the original brief
- [docs/DECISIONS.md](docs/DECISIONS.md): stack and design choices
- [CHANGELOG.md](CHANGELOG.md): every version, tied to the feedback that caused it
- JUDGES.md, docs/MATH.md, docs/USERS.md: written as the milestones land

## License

MIT, see [LICENSE](LICENSE).
