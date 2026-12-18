# Changelog

Every shipped version of Peekless, and the feedback that caused each change.
Format per entry: **feedback → change**, with who or what the feedback came
from (peer note, real user, own test). Only real feedback is listed.

## Unreleased

### M1 live spike (Fri 18 Dec 2026)
- Deployed to https://peekless.vercel.app (Vercel Hobby). `GET /` and
  `GET /api/health` return 200; the page shows the real number and a
  one-tap Text START button.
- `POST /api/linq/webhook`: Standard Webhooks verification with a 300 s
  replay guard, outbound-echo filter, event_id dedupe and Linq idempotency
  keys. Registered with Linq for the sandbox line.
- Test-mode replies: START/HELP menu, INK sends a test bubble under invisible
  ink, CONFETTI tests the reveal effect. Silent on opt-out words.
- Own test → change: Vercel's build failed under TypeScript 7 (Node types not
  found), so the project pins TypeScript 5.9.
- **Exit check passed (20:39–20:42 UTC):** on Toyyib's iPhone, START got a
  reply in 1.16 s, the INK bubble arrived blurred under invisible ink and
  revealed on swipe, CONFETTI played. Replies landed 0.5–1.2 s after each
  text; server time 84–170 ms. Trace: traces/2026-12-18_m1_ink_spike.md.
  The blurred-image fallback is not needed for iMessage players.

### M2 (started, paused for M1)
- Randomized-response estimator with tests (worked example, clamping,
  n<3, seeded 100,000-player simulation: p̂ = 0.2986 for p = 0.3).

### M0 scaffold (Thu 17 Dec 2026)
- Project skeleton: Hono app on Node/TypeScript, `GET /` placeholder page,
  `GET /api/health`, tests for both, and a consistency test that keeps the
  name, challenge and pitch identical in the README and config.
- Checked the live Linq docs and recorded where they differ from the build
  brief in docs/LINQ_NOTES.md.
- Not live yet: no Linq number, no deploy, no users.
