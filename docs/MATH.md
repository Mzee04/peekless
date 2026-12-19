# The dice confession: randomized response

Peekless cannot see who swiped the invisible ink. Nobody can: iMessage sends no
event for it. So after reveal, Peekless asks each player a question they can
answer honestly without giving themselves away, and works out only the group
total.

Code: [src/game/estimator.ts](../src/game/estimator.ts). Tests:
[tests/estimator.test.ts](../tests/estimator.test.ts) and
[tests/copy.test.ts](../tests/copy.test.ts). Every number below comes from
those tests or from `scripts/simulate_round.ts`; the command for each is given.

## The rule (forced-response design, one fair die)

Each player rolls a die in private and never tells anyone the result.

| Roll | Reply | Probability |
|---|---|---|
| 1 or 2 | YES, whatever happened | 1/3 |
| 3 or 4 | NO, whatever happened | 1/3 |
| 5 or 6 | the truth: YES if they peeked, NO if not | 1/3 |

**Why it protects you.** A YES can come from a forced roll of 1 or 2, so a YES
never proves someone peeked; a NO can come from 3 or 4, so it never proves they
didn't. Peekless stores no per-person answer at all, only the round's YES and NO
totals (the `players` table has `answered_at` and no answer column; a test checks
this). Only the total is shown, and only with at least 3 answers.

Exactly how much one YES tells you (Bayes, with a prior p that they peeked):
P(peeked | YES) = (1/3 + 1/3)·p / (1/3 + p/3) = 2p / (1 + p). With p = 0.3 that's
0.46 instead of 0.30: a nudge, not proof. P(peeked | NO) = p / (2 − p) = 0.18.

## The estimate

Let p be the true share of players who peeked, n the number of YES/NO answers,
and k the number of YES answers.

- P(YES) = 1/3 + p/3, so p = 3·P(YES) − 1.
- **Estimate: p̂ = 3·(k/n) − 1**, clamped to [0, 1] for display.
- Best guess: **"about round(p̂·n) of n peeked"**. Since v2 (peer review,
  @helenn_szn) the result **leads with the range** when n ≤ 6 or the range
  covers half the group or more, and gives the best guess second. Only a narrow
  range (a big group) leads with the best guess.
- Uncertainty: with q = 1/3 + p̂/3, Var(k/n) = q(1 − q)/n, so
  **Var(p̂) = 9·q(1 − q)/n**. The range shown is p̂ ± 1.96·√Var(p̂), clamped to
  [0, 1] and turned into a head count (floor of the low end, ceiling of the high end).
- **No number when n < 3**: the result says "not enough answers for an anonymous
  estimate". With fewer than 8 answers it adds that small groups are a playful hint.

## Worked example (from the brief, checked by a test)

n = 6 players; suppose 2 really peeked (p = 1/3). Expected YES count =
6 · (1/3 + 1/9) = 2.67. The answers come back YES, NO, YES, NO, YES, NO, so k = 3.

- p̂ = 3 · (3/6) − 1 = **0.5**, so "about 3 of 6 peeked".
- q = 1/3 + 0.5/3 = 0.5, Var(p̂) = 9 · 0.25 / 6 = 0.375, **SE = 0.6124**.
- 95% range: 0.5 ± 1.20 → clamped to [0, 1] → **0 to 6 people**.

The message players get (exact output, `tests/copy.test.ts`):

> 🎲 The dice say anywhere from 0 to 6 of 6 peeked. Nobody knows who. Did you?
> (Best guess: about 3. With 6 answers it's a playful hint, not a verdict: the dice add noise on purpose.)

(v1 said "about 3 of 6 peeked" first and the range second.)

## Edge checks (test output)

| k | n | raw p̂ | shown p̂ | "about X" | SE | range | note |
|---|---|---|---|---|---|---|---|
| 0 | 6 | −1.000 | 0.000 | 0 | 0.5774 | 0–6 | clamped up |
| 6 | 6 | 2.000 | 1.000 | 6 | 0.5774 | 0–6 | clamped down |
| 2 | 4 | 0.500 | 0.500 | 2 | 0.7500 | 0–4 | small group |
| 1 | 3 | 0.000 | 0.000 | 0 | 0.8165 | 0–3 | smallest allowed |
| 5 | 12 | 0.250 | 0.250 | 3 | 0.4270 | 0–12 | still wide |
| 40 | 100 | 0.200 | 0.200 | 20 | 0.1470 | 0–49 | |
| 1 | 2 | — | — | none | — | — | n < 3: no estimate |

## Does it recover the truth? (seeded simulation)

**100,000 simulated players, true p = 0.3, seed 20261217** (`tests/estimator.test.ts`):
29,966 peeked, 43,288 said YES, **p̂ = 0.2986** (SE 0.0047). The brief's check is
"within ±0.01 of 0.3"; it is.

**Small groups, honestly.** Real rounds have 3–12 players, where the noise that
protects people also blurs the count. 10,000 simulated rounds per size, true peek
rate 0.3, seed 20261219:

```
npx tsx scripts/simulate_round.ts --accuracy
```

| Players | Mean gap between "about X" and the true count | True count inside the shown range | Share of YES answers |
|---|---|---|---|
| 3 | 1.17 | 100.0% | 0.431 |
| 4 | 1.24 | 100.0% | 0.434 |
| 6 | 1.93 | 100.0% | 0.434 |
| 8 | 2.26 | 100.0% | 0.436 |
| 12 | 3.13 | 99.8% | 0.433 |
| 30 | 5.70 | 98.3% | 0.433 |
| 100 | 11.17 | 97.2% | 0.434 |

How to read it:
- The YES share sits at 0.433 for every size, matching theory: 1/3 + 0.3/3 = 0.4333.
- **For a family-sized group, "about X" is usually off by one or two people.**
  That's the price of nobody being exposed, and it's why every result carries
  its range and why the companion page calls it a hint, not a measurement.
- The range is honest: the true count lands inside it in 97–100% of rounds.

A single simulated round, start to finish through the real engine (every line
labeled SIMULATED, sample names, no real messages):

```
npx tsx scripts/simulate_round.ts --seed 20261219 --players 5
```

In that run, 1 of 5 simulated players peeked, 1 said YES, and the result was
a range of 0–5 with a best guess of 0. Since v2 the message reads "🎲 The dice
say anywhere from 0 to 5 of 5 peeked. … (Best guess: about 0. …)" (rerun
Sat 19 Dec 2026, same seed, same answers).

## Not in v1

The brief allows a less noisy rule for big groups later (for example, truth on
2 to 5). Peekless v1 keeps one rule for everyone, so the dice instructions
never change.
