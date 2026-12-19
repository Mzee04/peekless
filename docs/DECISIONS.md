# Design decisions

Choices made while building, with the reason for each. Change one only with a
reason, and log the change here.

| # | Decision | Why |
|---|---|---|
| 1 | **Hono app on Node 20+ / TypeScript**, default-exported from `src/index.ts` | Vercel detects Hono at that path with no config. One app serves the page, the API and the webhook, and tests call it in-process with `app.request()`. |
| 2 | **Plain `fetch` to the Linq API, no SDK** | The SDK is optional in the docs, and the Quickstart and the OpenAPI spec show different body shapes for follow-up messages (see LINQ_NOTES.md). Building the JSON ourselves makes the invisible-ink payload explicit and unit-testable. |
| 3 | **Own Standard Webhooks verifier** (about 30 lines) | Easy to test for bad signatures, the 300-second replay guard and rotated secrets, with no extra dependency. |
| 4 | **Postgres: Neon (Vercel Marketplace, free plan) in production; PGlite (in-process Postgres) for tests and local dev** | Same SQL everywhere. Postgres gives atomic phase changes (`UPDATE ... WHERE phase = 'wrapped' RETURNING`), so a reveal fires exactly once even if two requests race; `ON CONFLICT DO NOTHING` gives webhook dedupe and "first YES/NO wins". |
| 5 | **Lazy reveal + REVEAL NOW + demo durations; backstop is a GitHub Actions schedule calling `/api/tick`** | Vercel Hobby cron runs once a day (±59 min), and lazy evaluation needs traffic. A scheduled GitHub Actions workflow is free on a public repo. Vercel cron stays optional. |
| 6 | **`LIVE_REPLIES=false` by default** | Real texts go out only after Toyyib turns it on. Until then the webhook verifies and records redacted turns but sends nothing. |
| 7 | **Ink or fallback is decided from the player's own inbound `service`** | Free and current; capability checks are rate-limited to 1 per 10 s. |
| 8 | **Ack the webhook fast; fan-out after the response with `waitUntil`, throttled, honoring `Retry-After`** | Linq's webhook timeout is 10 s, and sandbox accounts have a per-minute send limit. |
| 9 | **No LLM in the loop** | Commands are deterministic (START, NEW, JOIN, GIFT, SEND, STATUS, REVEAL NOW, RESULT, YES, NO, HELP, STOP). The estimate is plain code. Never use CANCEL, END or QUIT as commands: Linq treats them as opt-out. |
| 10 | **Repo-local git email is the GitHub noreply address** | Commits link to github.com/Mzee04 without exposing a personal email. |
| 11 | **Every state change is one SQL statement** (compare-and-set phase changes; a CTE records an answer and bumps the totals together) | Works the same on PGlite and Neon's HTTP driver, which has no interactive transactions. Two webhooks racing on the same round can't both reveal it or both count an answer. |
| 12 | **No per-person answer is ever stored** | The `players` table has `answered_at` only; the round keeps YES/NO totals. Even a database leak can't say who answered YES. Gifts are wiped when the round ends. |
| 13 | **Explicit SEND, at least 3 players** | The brief allowed sending as soon as every joined player has a gift, but that fires after the first gift. Three is the minimum for an anonymous estimate. |
| 14 | **A duplicate GIFT replaces the earlier one, and the host is told** | The brief said pick one. Replacing lets a host fix a typo before SEND; nothing can change after SEND. |
| 15 | **The host sits out the confession** | The host wrote every gift, so they have nothing to peek at. They get the result with wording that doesn't ask "Did you?". |
| 16 | **Non-iMessage players get a sealed gift: no gift text until reveal** | A plain SMS would show the gift at once, which would spoil the game. Decided from the player's own inbound `service`. |
| 17 | **Confession closes when everyone answers, on RESULT, or after the round's duration (min 10 min, max 12 h)** | Results can't hang forever if one player goes quiet. Opted-out players aren't waited for. |
| 18 | **Every result shows its range** | Simulation shows "about X" is off by 1–2 people in family-sized groups (docs/MATH.md). Saying so is the honest version. |
| 19 | **Lobbies expire silently after 48 h** | Abandoned rounds don't block their host from starting a new one. |
| 20 | **node-postgres pool + `attachDatabasePool`, not the Neon HTTP driver** | The engine runs ~10–20 small queries per text; a warm TCP connection in the same region (iad1) beats one HTTP round trip per query. Works with any Postgres. |
| 21 | **Replies inline, fan-out after the response** | The texter's own reply is the latency people feel, so it goes before we answer Linq (10 s timeout). Gifts and notices to others go right after via `waitUntil`. |
| 22 | **Event dedupe in Postgres, recorded before the engine runs** | A Linq redelivery to a different instance is still ignored. If the engine throws, the event is forgotten so Linq's retry gets processed. |
| 23 | **DEMO: 1 real player + 3 simulated, 1-minute reveal** | Real rounds need 3+ players, so a lone judge couldn't finish one. Simulated players are named "Sim …", labeled in every message, answer by the same dice rule, and their rounds are counted separately from real ones. |
| 24 | **Opt back in only with START or UNSTOP** | After STOP, a casual "hello?" shouldn't restart messages. |
| 25 | **`/api/brain` uses a separate "web" realm** | Judges get the real engine without touching live rounds, the live number or the live counts. |
| 26 | **Entry file is `src/index.ts`; routes live in `src/routes.ts`** | Vercel's Hono preset picks `app.*` before `index.*` and needs the entry to import `hono`. |
| 27 | **Small-group results lead with the range** (v2, peer review @helenn_szn) | With 6 or fewer answers the 95% range is always 0 to n, so "about 4 of 4" reads like a verdict when it's a hint. Lead with the range when n ≤ 6 or the range covers half the group or more; the best guess comes second. |
| 28 | **The browser die is client-side only** (v2, peer reviews @duc-34, @helenn_szn) | The roll is the private part of the confession. Rolling in page JavaScript with `crypto.getRandomValues` keeps it off the server, out of logs and out of `/api/turns`; a test checks the page makes no new network calls. |
| 29 | **v2 copy changes add no messages** (v2, peer review @erin) | The rule line and the "Next:" hint ride on messages that were already sent, so the Linq flow (order, effects, idempotency keys, send count) stays exactly as tested on the iPhone. |
