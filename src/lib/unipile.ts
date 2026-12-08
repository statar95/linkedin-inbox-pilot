// The only file that talks to Unipile. Payload shapes vary a little between webhook
// bodies and API responses, so normalizeMessage() accepts both.
// Reference: https://developer.unipile.com

import { config, hasUnipile } from "./config";
import type { Message } from "./types";

type Json = Record<string, unknown>;

async function api<T = Json>(path: string, init?: RequestInit): Promise<T> {
  if (!hasUnipile()) throw new Error("Unipile is not configured (UNIPILE_DSN / UNIPILE_API_KEY)");
  const res = await fetch(`https://${config.unipileDsn}/api/v1${path}`, {
    ...init,
    headers: {
      "X-API-KEY": config.unipileKey,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Unipile ${init?.method ?? "GET"} ${path} -> ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

const items = (r: Json): Json[] => (Array.isArray(r.items) ? (r.items as Json[]) : []);

export const unipile = {
  listChats: async (limit = 25) =>
    items(await api(`/chats?account_id=${encodeURIComponent(config.unipileAccountId)}&limit=${limit}`)),

  listMessages: async (chatId: string, limit = 30) =>
    items(await api(`/chats/${encodeURIComponent(chatId)}/messages?limit=${limit}`)),

  /** Names and headlines live on attendees, not on chats or messages. */
  listAttendees: async (chatId: string) => items(await api(`/chats/${encodeURIComponent(chatId)}/attendees`)),

  sendMessage: (chatId: string, text: string) =>
    api(`/chats/${encodeURIComponent(chatId)}/messages`, { method: "POST", body: JSON.stringify({ text }) }),
};

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/**
 * Accepts either shape:
 * - webhook body: { message: "<text>", message_id, chat_id, sender: { attendee_name, attendee_provider_id }, timestamp, is_sender }
 * - API message:  { id, chat_id, text, sender_id, is_sender: 0|1, timestamp }
 */
export function normalizeMessage(raw: Json, chatIdFallback = ""): Message & { sender_provider_id?: string } {
  const sender = (raw.sender ?? {}) as Json;
  const attachments = Array.isArray(raw.attachments) ? raw.attachments : [];
  const text =
    str(raw.text) ?? str(raw.message) ?? str(raw.body) ?? (attachments.length ? `[${attachments.length} attachment(s)]` : "");
  return {
    id: String(raw.message_id ?? raw.id ?? crypto.randomUUID()),
    chat_id: String(raw.chat_id ?? chatIdFallback),
    is_me: Number(raw.is_sender ?? 0) === 1 || raw.is_sender === true,
    sender_name: str(sender.attendee_name) ?? str(sender.name) ?? str(raw.sender_name) ?? null,
    sender_provider_id: str(raw.sender_id) ?? str(sender.attendee_provider_id),
    text,
    sent_at: str(raw.timestamp) ?? str(raw.date) ?? new Date().toISOString(),
  };
}

/** Pick the other person in a 1:1 chat from an attendee list. */
export function otherAttendee(attendees: Json[]): { name?: string; headline?: string; provider_id?: string } {
  const a = attendees.find((x) => !x.is_self) ?? attendees[0];
  if (!a) return {};
  return {
    name: str(a.name),
    headline: str((a.specifics as Json | undefined)?.occupation) ?? str(a.headline),
    provider_id: str(a.provider_id),
  };
}
