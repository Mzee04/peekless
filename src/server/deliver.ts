import type { Outgoing } from "../game/engine.js";
import type { ChatMessageInput, SendResult } from "../linq/client.js";

export interface Sender {
  sendToChat(chatId: string, input: ChatMessageInput): Promise<SendResult>;
}

export interface DeliverOptions {
  log: (entry: Record<string, unknown>) => void;
  sleep?: (ms: number) => Promise<void>;
  /** Called after each message is sent (or finally fails). */
  onResult?: (out: Outgoing, ok: boolean) => Promise<void>;
  concurrency?: number;
  maxAttempts?: number;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Sends engine output through Linq. Messages to one chat go strictly in order
 * (teaser before gift, dice rules before the unwrapped gift); different chats
 * go a few at a time. Retryable failures (429, 5xx, network) wait for
 * Retry-After or back off, up to 3 attempts. Every send carries the engine's
 * deterministic idempotency key, so a retry never double-sends.
 */
export async function deliver(sender: Sender, outs: Outgoing[], opts: DeliverOptions): Promise<{ sent: number; failed: number }> {
  const sleep = opts.sleep ?? realSleep;
  const maxAttempts = opts.maxAttempts ?? 3;
  const byChat = new Map<string, Outgoing[]>();
  for (const o of outs) byChat.set(o.chatId, [...(byChat.get(o.chatId) ?? []), o]);
  const queues = [...byChat.values()];
  let sent = 0;
  let failed = 0;

  const sendOne = async (o: Outgoing) => {
    const input: ChatMessageInput = {
      text: o.text,
      idempotencyKey: o.key,
      ...(o.effect ? { effect: o.effect } : {}),
      ...(o.overrideOptout ? { overrideOptout: true } : {}),
    };
    for (let attempt = 1; ; attempt++) {
      const res = await sender.sendToChat(o.chatId, input);
      if (res.ok) return true;
      opts.log({ evt: "send_failed", person: o.personId, kind: o.kind, status: res.status, code: res.code, retryable: res.retryable, attempt });
      if (!res.retryable || attempt >= maxAttempts) return false;
      const wait = res.retryAfter !== undefined ? res.retryAfter * 1000 : 500 * 2 ** attempt;
      await sleep(Math.min(Math.max(wait, 250), 10_000));
    }
  };

  const worker = async () => {
    for (let q = queues.shift(); q; q = queues.shift()) {
      for (const o of q) {
        const ok = await sendOne(o);
        if (ok) sent++;
        else failed++;
        await opts.onResult?.(o, ok);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 3, queues.length) }, worker));
  return { sent, failed };
}
