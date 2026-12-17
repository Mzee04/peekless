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
