import type { Conversation, Draft, DraftStatus, EventKind, EventRow, Message, QueueItem, Rule } from "../types";

export type NewDraft = Pick<Draft, "chat_id" | "text" | "model" | "rule_id" | "rule_confidence">;

/**
 * Everything the app persists. Two implementations: Supabase (real use) and a local
 * JSON file (mock mode, when SUPABASE_URL is unset). Both behave the same.
 */
export interface Store {
  readonly kind: "supabase" | "file";

  getConversation(id: string): Promise<Conversation | null>;
  upsertConversation(c: Partial<Conversation> & { id: string }): Promise<void>;

  /** Returns false if the message id was already stored (webhooks can be delivered twice). */
  insertMessage(m: Message): Promise<boolean>;
  listMessages(chatId: string): Promise<Message[]>;

  /** Replaces any pending draft for the chat. */
  putDraft(d: NewDraft): Promise<Draft>;
  getPendingDraft(chatId: string): Promise<Draft | null>;
  resolveDraft(id: string, status: DraftStatus, text?: string): Promise<void>;

  /** Inbox plus snoozed conversations whose snooze has run out. */
  listQueue(): Promise<QueueItem[]>;

  getStyleProfile(): Promise<{ profile_text: string; sample_count: number } | null>;
  setStyleProfile(profile_text: string, sample_count: number): Promise<void>;

  listRules(): Promise<Rule[]>;
  upsertRule(r: Partial<Rule> & { name: string; when_text: string; do_text: string }): Promise<Rule>;
  deleteRule(id: string): Promise<void>;

  logEvent(kind: EventKind, chatId: string | null, detail?: Record<string, unknown>): Promise<void>;
  listEvents(limit: number): Promise<EventRow[]>;
  countEventsSince(kind: EventKind, sinceIso: string): Promise<number>;
  lastEventAt(kinds: EventKind[]): Promise<string | null>;
}

export const QUEUE_LIMIT = 200;
export const TRANSCRIPT_LIMIT = 50;
