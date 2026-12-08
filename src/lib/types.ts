export type Category = "needs_reply" | "fyi" | "spam" | "decline";
export const CATEGORIES: Category[] = ["needs_reply", "fyi", "spam", "decline"];

export type ConversationStatus = "inbox" | "archived" | "snoozed";

export interface Conversation {
  id: string; // Unipile chat_id
  attendee_name: string | null;
  attendee_headline: string | null;
  attendee_provider_id: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  status: ConversationStatus;
  snooze_until: string | null;
  category: Category | null;
  priority: number | null; // 1 high, 2 normal, 3 low
  summary: string | null;
  triaged_at: string | null;
  created_at?: string;
}

export interface Message {
  id: string; // Unipile message_id
  chat_id: string;
  is_me: boolean;
  sender_name: string | null;
  text: string;
  sent_at: string;
}

export type DraftStatus = "pending" | "sent" | "edited_sent" | "dismissed" | "auto_sent";

export interface Draft {
  id: string;
  chat_id: string;
  text: string;
  status: DraftStatus;
  model: string | null;
  rule_id: string | null;
  rule_confidence: number | null;
  created_at: string;
  resolved_at: string | null;
}

export type RuleMode = "review" | "auto";

export interface Rule {
  id: string;
  name: string;
  when_text: string; // plain English trigger
  do_text: string; // plain English action
  mode: RuleMode;
  enabled: boolean;
  created_at: string;
}

export type EventKind =
  | "webhook_received"
  | "triaged"
  | "drafted"
  | "sent"
  | "auto_sent"
  | "auto_send_blocked"
  | "archived"
  | "dismissed"
  | "snoozed"
  | "style_profile_built"
  | "error";

export interface EventRow {
  id: string;
  kind: EventKind;
  chat_id: string | null;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export interface QueueItem {
  conversation: Conversation;
  messages: Message[];
  draft: Draft | null;
}
