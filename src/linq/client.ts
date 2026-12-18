// Minimal Linq Partner API v3 client using fetch. Payload shapes follow the
// OpenAPI spec (https://cdn.linqapp.com/openapi/linq-api-v3.yaml), checked
// 17 Dec 2026. See docs/LINQ_NOTES.md.

export type Effect =
  | { type: "bubble"; name: "invisible" | "slam" | "loud" | "gentle" }
  | { type: "screen"; name: "confetti" | "fireworks" | "celebration" | "sparkles" | "balloons" };

export const INVISIBLE_INK: Effect = { type: "bubble", name: "invisible" };
export const CONFETTI: Effect = { type: "screen", name: "confetti" };

export interface ChatMessageInput {
  text: string;
  effect?: Effect;
  idempotencyKey?: string;
  overrideOptout?: boolean;
}

/** Body for POST /v3/chats/{chatId}/messages (SendMessageToChatRequest). */
export function buildChatMessageBody(input: ChatMessageInput) {
  if (!input.text) throw new Error("message text is required");
  const message: Record<string, unknown> = { parts: [{ type: "text", value: input.text }] };
  if (input.effect) message.effect = input.effect;
  if (input.idempotencyKey) message.idempotency_key = input.idempotencyKey.slice(0, 255);
  const body: Record<string, unknown> = { message };
  if (input.overrideOptout) body.override_optout = true;
  return body;
}

export type SendResult =
  | { ok: true; status: number; messageId: string | undefined }
  | { ok: false; status: number; code: number | undefined; retryable: boolean; retryAfter: number | undefined; message: string };

export interface LinqClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class LinqClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: LinqClientOptions) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? "https://api.linqapp.com/api/partner").replace(/\/+$/, "");
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 8000;
  }

  private async request(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    let json: any = undefined;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    return { status: res.status, json };
  }

  async sendToChat(chatId: string, input: ChatMessageInput): Promise<SendResult> {
    try {
      const { status, json } = await this.request("POST", `/v3/chats/${encodeURIComponent(chatId)}/messages`, buildChatMessageBody(input));
      if (status >= 200 && status < 300) return { ok: true, status, messageId: json?.message?.id };
      const err = json?.error ?? {};
      return {
        ok: false,
        status,
        code: typeof err.code === "number" ? err.code : undefined,
        retryable: status === 429 || status >= 500,
        retryAfter: typeof err.retry_after === "number" ? err.retry_after : undefined,
        message: typeof err.message === "string" ? err.message : `HTTP ${status}`,
      };
    } catch (e) {
      return { ok: false, status: 0, code: undefined, retryable: true, retryAfter: undefined, message: (e as Error).name };
    }
  }

  async listPhoneNumbers() {
    return this.request("GET", "/v3/phone_numbers");
  }

  async listWebhookSubscriptions() {
    return this.request("GET", "/v3/webhook-subscriptions");
  }

  async createWebhookSubscription(targetUrl: string, events: string[], phoneNumbers?: string[]) {
    return this.request("POST", "/v3/webhook-subscriptions", {
      target_url: targetUrl,
      subscribed_events: events,
      ...(phoneNumbers ? { phone_numbers: phoneNumbers } : {}),
    });
  }
}
