import type { Conversation } from "../types";

/** A conversation is in the queue if it is in the inbox, or snoozed and the snooze has passed. */
export function isInQueue(c: Conversation, nowMs = Date.now()): boolean {
  if (c.status === "inbox") return true;
  return c.status === "snoozed" && !!c.snooze_until && Date.parse(c.snooze_until) <= nowMs;
}

/** Highest priority first, then most recent. */
export function sortQueue(cs: Conversation[]): Conversation[] {
  return [...cs].sort(
    (a, b) => (a.priority ?? 2) - (b.priority ?? 2) || (b.last_message_at ?? "").localeCompare(a.last_message_at ?? ""),
  );
}
