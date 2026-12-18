# Linq API notes (checked against the live docs)

Checked Thu 17 Dec 2026 against:
- https://docs.linqapp.com/channel/imessage/llms-full.txt
- https://cdn.linqapp.com/openapi/linq-api-v3.yaml (OpenAPI 3.1, "Linq Partner API")
- https://merryshipmas.com/llms-full.txt, /rules and /challenges

Where the live docs and the build brief disagree, the live docs win. Every
difference is listed at the bottom.

## Confirmed facts Peekless depends on

**Base URL and auth.** `https://api.linqapp.com/api/partner`, header
`Authorization: Bearer <LINQ_API_KEY>`. Errors return
`{ success: false, error: { status, code, message, doc_url, retry_after? }, trace_id }`.

**Send into an existing chat.** `POST /v3/chats/{chatId}/messages`
(operationId `sendMessageToChat`). Body schema `SendMessageToChatRequest`:

```json
{
  "message": {
    "parts": [{ "type": "text", "value": "A gift for you..." }],
    "effect": { "type": "bubble", "name": "invisible" },
    "idempotency_key": "optional, max 255 chars"
  }
}
```

The OpenAPI spec has this exact invisible-ink example (`with_invisible_ink`).
Response: `{ chat_id, message }`.

**Effects.** `effect.type` is `screen` or `bubble`. Bubble names: `slam`,
`loud`, `gentle`, `invisible` ("blurred until the recipient swipes to reveal
it"). Screen names include `confetti`, `fireworks`, `celebration`, `sparkles`.
One effect per message. iMessage only: silently ignored over RCS and SMS.
Effects work with text and media parts.

**First message of a new chat.** The group-chat guide says a new chat's first
message allows no link, no `reply_to` and no message effect. Peekless never
creates chats: every player texts first, so the gift always goes into an
existing chat.

**Capability check.** `POST /v3/capability/check_imessage` with
`{ "address": "+1555...", "from"?: "+1..." }` returns
`{ address, available, reason?, selected_service? }`. Rate limit: 1 call per
10 seconds; cache for minutes, not days.

**Inbound webhook (version 2026-02-03).** Envelope:
`{ api_version, webhook_version, event_type, event_id, created_at, trace_id, partner_id, data }`.
For `message.received`, `data` has `chat.id`, `chat.is_group`,
`chat.health_status`, `id`, `direction` ("inbound"), `sender_handle.handle`
(the phone number), `sender_handle.service` ("iMessage", "RCS" or "SMS"),
`parts[]` (`{ type: "text", value }`), `effect`, `reply_to`, `service`.
Pin the version with `?version=2026-02-03` on the subscription URL.

**Event types** (canonical list): `message.sent`, `message.received`,
`message.read`, `message.delivered`, `message.failed`, `message.edited`,
`reaction.added`, `reaction.removed`, `poll.received`, `poll.failed`, plus
account events such as `phone_number.status_updated`. **None reports a swipe on
invisible ink.** `message.read` only means the chat was read.

**Webhook signing (Standard Webhooks).** Headers `webhook-id`,
`webhook-timestamp` (unix seconds), `webhook-signature` (`v1,<base64>`, may be
space-separated list). Signed content `${id}.${timestamp}.${rawBody}`, HMAC-SHA256
with the base64-decoded secret after stripping `whsec_`. Reject timestamps older
than 5 minutes; compare in constant time; dedupe on `event_id`. Deliveries come
from `54.157.59.12`. At-least-once delivery, retried for up to 1 hour.

**Webhook subscription.** `POST /v3/webhook-subscriptions` with
`{ target_url, subscribed_events[], phone_numbers?[] }`. The response includes
`signing_secret` **once**; it cannot be retrieved later.

**Opt-out.** Linq itself blocks further sends (403, error `2024`) after a
recipient sends one of: `STOP`, `UNSUBSCRIBE`, `OPTOUT`, `CANCEL`, `END`,
`QUIT` (whole message), or `OPT OUT` in any casing. One courtesy reply may set
`override_optout: true`, once per opt-out.

**Error 2008** (403): "Recipient not allowed". In sandbox mode recipients must
message you first.

**Rate limits.** 30 messages per 60 s per sender–recipient pair (429, code
`1007`, `Retry-After` header). Sandbox accounts also have a per-minute send
allowance and a daily limit that resets at midnight UTC (exact numbers are not
in the docs). Recommended ceiling 7,000 messages per line per day.

**Idempotency.** `message.idempotency_key` (max 255 chars): a retry with the
same key returns the original response instead of sending twice.

## Differences from the build brief

1. **Webhook response timeout is 10 seconds, not 60.** The event playbook says
   "60s hard webhook timeout", but Linq's webhook docs list a 10-second response
   timeout and retry on timeouts. Plan: verify, dedupe, save state and answer
   the sender quickly, then return 200 and do bigger fan-outs (gifts,
   confessions, results) after the response with Vercel's `waitUntil`.
2. **Capability checks are limited to 1 per 10 seconds.** Checking every player
   right before sending gifts would take a minute for 6 players. Plan: record
   `sender_handle.service` from each player's own JOIN text (free, and current),
   and only use `check_imessage` as an optional, cached confirmation.
3. **Two shapes for follow-up messages.** The Quickstart shows
   `POST /v3/chats/{chat_id}/messages` with `{ "parts": [...] }` at the top
   level, but the OpenAPI schema requires `{ "message": { "parts": [...] } }`
   and has the invisible-ink example in that shape. Peekless follows the
   OpenAPI spec. The M1 spike confirms it on a real iPhone.
4. **Opt-out words that look like commands.** Linq treats `CANCEL`, `END` and
   `QUIT` as opt-out. A host who texts "END" to close a round would opt out of
   the whole number. Peekless must never use those words as commands, and must
   treat them as STOP.
5. **The webhook secret only exists after a public URL exists.** The brief asks
   for the webhook secret as an env var in M0, but Linq returns
   `signing_secret` only when the subscription is created, and creating one
   needs a public HTTPS `target_url`. So the secret comes in M1, right after the
   first deploy, from a script that saves it without printing it.
6. **Correction (18 Dec): chat events do exist.** The webhook guide's short list
   has no `chat.*` events, but the OpenAPI `WebhookEventType` enum includes
   `chat.created`, `chat.typing_indicator.started` and others, and the sandbox
   comes with a Linq-owned `chat.created` subscription. The brief was right.
   Still no event reports a swipe on invisible ink.
7. **Recommended send path.** Linq recommends `POST /v3/messages` with `to` and
   no `from`, so Linq picks the line. Peekless replies into the chat the player
   opened, using `POST /v3/chats/{chatId}/messages` with the chat id from the
   webhook. Both are documented, and Linq's own example agent does the same.
8. **Vercel Hobby cron runs once a day, ±59 minutes** (Vercel docs, checked
   today). Lazy evaluation stays the main mechanism, as the brief says.

## Live account facts (M1, Fri 18 Dec 2026)

- Sandbox line `+14045630924`: `line_status` ACTIVE, `line_type` iMessage.
- Its `reputation.state` was already **NEEDS_ATTENTION** before Peekless sent
  anything (reason codes `overall_conversation_health`, `volume_spike`,
  `new_conversation_rate`). Linq: "Messages are still sending normally"; the
  fix is a slower pace and conversations people reply to. Peekless is
  inbound-first and reply-driven by design; keep test volume low.
- Webhook subscription `eb7efacd-…` targets
  `https://peekless.vercel.app/api/linq/webhook?version=2026-02-03` for
  `message.received`, `message.delivered`, `message.failed`,
  `phone_number.status_updated`, filtered to the sandbox line. A Linq-owned
  `chat.created` subscription (sandbox welcome) also exists; leave it alone.
- Production probe: a correctly signed `message.delivered` returned 200
  (ignored), a forged signature returned 401, an unsigned request 401.
- **Invisible ink works from the sandbox line** (real iPhone, 20:41 UTC):
  `POST /v3/chats/{chatId}/messages` with
  `{ "message": { "parts": [...], "effect": { "type": "bubble", "name": "invisible" } } }`
  arrived blurred and revealed on swipe; Linq's message history shows
  `effect: {type: bubble, name: invisible}`, delivered. The OpenAPI shape is
  the right one (difference 3 above is settled). Screen effect `confetti`
  works the same way. See traces/2026-12-18_m1_ink_spike.md.
- Linq's own sandbox welcome replies ("Activated. You can now text <handle>
  …") put raw handles in outbound text. The public turn mirror must redact
  outbound text as well as inbound.
