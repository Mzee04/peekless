# Changelog

Every shipped version of Peekless, and the feedback that caused each change.
Format per entry: **feedback → change**, with who or what the feedback came
from (peer note, real user, own test). Only real feedback is listed.

## v1.0.1 (Sat 19 Dec 2026)

- **Live check on a real iPhone (17:53 UTC):** Toyyib texted DEMO, REVEAL
  and an answer to +14045630924 and got the whole round: intro, gift under
  the invisible-ink effect, dice rules, unwrapped gift with confetti, and the
  result. Peekless replied 171–352 ms after each text (median 234 ms, 6
  messages). The background wake-up ran on time at reveal + 1.5 s. Trace:
  traces/2026-12-19_v1_demo_iphone.md.
- Own test → change (that trace): the demo player's placeholder name "You"
  made the redactor log every "you" as "[name]". Names Peekless makes up
  (You, Sim …, Player N) are no longer redacted; real names still are.
- `GET /api/trace` (secret-protected) and `scripts/export_trace.ts` write
  redacted traces from the live database.

## v1.0.0 (Sat 19 Dec 2026): the game goes live

Live at https://peekless.vercel.app on +14045630924. Source: https://github.com/Mzee04/peekless

- The Linq webhook now runs the full game engine on Neon Postgres (free
  plan, Vercel Marketplace). Event ids are deduped in the database, so a
  redelivery to another instance is still ignored.
- Replies to the texter go out before the webhook answers; everyone
  else's messages go out right after (waitUntil), in order per chat, with
  Retry-After and backoff on 429/5xx and the same idempotency key on
  every retry.
- **DEMO**: a 1-minute solo round with 3 simulated players, so one person
  (or a judge) can finish a whole round alone. Why: own test → the brief's
  rules need 3+ players, so nobody could try the full flow alone, me
  included.
- Companion page: Text START and DEMO buttons, QR code, how it works,
  dice rules and why they protect you, a browser tester on
  `POST /api/brain`, live counts, the last 5 redacted turns, and honest
  limits.
- `POST /api/tick` plus a GitHub Actions timer every 5 minutes, because
  Vercel Hobby cron runs once a day. Short rounds also get a background
  wake-up at their reveal time.
- Own test → change: "hello?" after STOP opted people back in; only
  START (or UNSTOP) does now.
- Own test → change: free text typed to the number is logged as
  "[other text]", because it can contain names the redactor can't know.
- Own test → change: the first production deploy returned 500 on every
  route (Vercel's Hono preset picked `src/app.ts` as the entry point).
  Renamed it to `src/routes.ts` and redeployed in about 3 minutes.
- Production checks after deploy: `/api/health` reports the database ok;
  a signed `message.delivered` probe → 200 ignored, forged → 401,
  unsigned → 401; `/api/tick` → 401 without the secret, 200 with it; a
  browser DEMO round took 45–107 ms of engine time per text.
- Tests: 82 passing, locally and in GitHub Actions CI.

## Before v1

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

### M2 core game engine, offline (Sat 19 Dec 2026)
- Command parser: START, HELP, NEW [duration], JOIN <code> [name], NAME,
  GIFT, SEND, STATUS, REVEAL NOW, RESULT [ANYWAY], YES/NO, STOP. Linq's
  opt-out words (STOP, CANCEL, END, QUIT, ...) are never commands.
- Join codes like PEEK-7K2Q from an alphabet without 0/O/1/I/L.
- Postgres store (PGlite locally, Neon planned for production). Phase changes
  are atomic, answers are counted without storing who said what, gifts are
  wiped after the round.
- Round engine: lobby → gifts under invisible ink → lazy reveal (dice rules
  plus the unwrapped gift with confetti) → result. Non-iMessage players get a
  sealed gift. STOP sends one goodbye and then nothing.
- Redaction for anything public: phones, emails, names, gift text, join codes
  and confession answers.
- Offline simulator with every line labeled SIMULATED, and an accuracy sweep
  (docs/MATH.md).
- Own test → change: the simulated transcript showed the host's result asking
  "Did you?" though hosts don't play; hosts get their own wording now.
- Own test → change: estimator output showed 5 YES of 12 still fits anywhere
  from 0 to 12, but groups of 8+ got no caveat. Every result now carries its
  range.
- Tests: 76 passing (engine 17, webhook 16, commands and redaction 14,
  estimator 10, Linq client 7, health 5, result wording 3, simulator 2,
  consistency 2).
  Engine time per inbound text in the simulator: median 2.1 ms, max 6.6 ms
  (in-process Postgres, no network; seed 20261219, 18 texts).
- Not live yet: the webhook still runs the M1 test-mode brain.

### M0 scaffold (Thu 17 Dec 2026)
- Project skeleton: Hono app on Node/TypeScript, `GET /` placeholder page,
  `GET /api/health`, tests for both, and a consistency test that keeps the
  name, challenge and pitch identical in the README and config.
- Checked the live Linq docs and recorded where they differ from the build
  brief in docs/LINQ_NOTES.md.
- Not live yet: no Linq number, no deploy, no users.
