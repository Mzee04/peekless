// Parses Linq webhook envelopes. Primary shape is webhook_version 2026-02-03
// (we pin it on the subscription URL); the older 2025-01-01 shape is accepted
// as a fallback so a mis-pinned subscription still works.

export interface InboundText {
  eventId: string;
  chatId: string;
  isGroup: boolean;
  senderHandle: string; // raw phone/email: server-side only, never log it
  service: string; // "iMessage" | "RCS" | "SMS"
  text: string;
}

export type ParsedEvent =
  | { kind: "inbound_text"; msg: InboundText }
  | { kind: "ignored"; eventId: string | undefined; eventType: string | undefined; reason: string };

function partsText(parts: unknown): string {
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((p): p is { type: string; value: string } => !!p && (p as any).type === "text" && typeof (p as any).value === "string")
    .map((p) => p.value)
    .join("\n")
    .trim();
}

export function parseWebhookEvent(body: unknown): ParsedEvent {
  const env = (body ?? {}) as Record<string, any>;
  const eventId: string | undefined = typeof env.event_id === "string" ? env.event_id : undefined;
  const eventType: string | undefined = typeof env.event_type === "string" ? env.event_type : undefined;
  const ignored = (reason: string): ParsedEvent => ({ kind: "ignored", eventId, eventType, reason });

  if (!eventId) return ignored("no_event_id");
  if (eventType !== "message.received") return ignored("not_message_received");
  const d = env.data ?? {};

  // 2026-02-03 shape
  if (d.chat && typeof d.chat.id === "string") {
    if (d.direction !== "inbound") return ignored("outbound_echo");
    const sender = d.sender_handle ?? {};
    if (sender.is_me === true) return ignored("outbound_echo");
    if (typeof sender.handle !== "string") return ignored("no_sender");
    return {
      kind: "inbound_text",
      msg: {
        eventId,
        chatId: d.chat.id,
        isGroup: d.chat.is_group === true,
        senderHandle: sender.handle,
        service: String(sender.service ?? d.service ?? "unknown"),
        text: partsText(d.parts),
      },
    };
  }

  // 2025-01-01 shape
  if (typeof d.chat_id === "string") {
    if (d.is_from_me === true || d.from_handle?.is_me === true) return ignored("outbound_echo");
    const handle = d.from_handle?.handle ?? d.from;
    if (typeof handle !== "string") return ignored("no_sender");
    return {
      kind: "inbound_text",
      msg: {
        eventId,
        chatId: d.chat_id,
        isGroup: d.is_group === true,
        senderHandle: handle,
        service: String(d.from_handle?.service ?? d.service ?? "unknown"),
        text: partsText(d.message?.parts),
      },
    };
  }
  return ignored("unknown_shape");
}
