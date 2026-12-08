// The core loop: store an inbound message, triage the conversation, draft a reply,
// and (only if every trust-ladder gate passes) send it on a rule's behalf.

import { buildStyleProfile, triageConversation } from "./claude";
import { config, hasUnipile } from "./config";
import { canAutoSend } from "./rules";
import { getStore, type Store } from "./store";
import type { Conversation, Message } from "./types";
import { normalizeMessage, otherAttendee, unipile } from "./unipile";

export interface Inbound {
  message: Message;
  attendee?: { name?: string; headline?: string; provider_id?: string };
}

export interface IngestResult {
  chat_id: string;
  stored: boolean;
  triaged: boolean;
  category?: string;
  drafted?: boolean;
  auto_sent?: boolean;
}

/** Store one message and, if it came from the other side, re-triage the conversation. */
export async function ingest(inbound: Inbound, opts: { triage?: boolean } = {}): Promise<IngestResult> {
  const store = getStore();
  const m = inbound.message;
  if (!m.chat_id) throw new Error("message has no chat_id");

  const existing = await store.getConversation(m.chat_id);
  const patch: Partial<Conversation> & { id: string } = { id: m.chat_id };
  if (!existing?.last_message_at || m.sent_at >= existing.last_message_at) {
    patch.last_message_at = m.sent_at;
    patch.last_message_preview = m.text.slice(0, 160);
  }
  if (!m.is_me) {
    patch.attendee_name = inbound.attendee?.name ?? m.sender_name ?? existing?.attendee_name ?? null;
    if (inbound.attendee?.headline) patch.attendee_headline = inbound.attendee.headline;
    if (inbound.attendee?.provider_id) patch.attendee_provider_id = inbound.attendee.provider_id;
    // A new inbound message brings an archived or snoozed thread back to the inbox.
    patch.status = "inbox";
    patch.snooze_until = null;
  }
  await store.upsertConversation(patch);

  const stored = await store.insertMessage(m);
  const result: IngestResult = { chat_id: m.chat_id, stored, triaged: false };
  if (!stored || m.is_me || opts.triage === false) return result;

  return { ...result, ...(await triageAndDraft(store, m.chat_id)) };
}

export async function triageAndDraft(store: Store, chatId: string) {
  const [conv, messages, rules, style] = await Promise.all([
    store.getConversation(chatId),
    store.listMessages(chatId),
    store.listRules(),
    store.getStyleProfile(),
  ]);
  if (!conv) throw new Error(`unknown conversation ${chatId}`);

  const t = await triageConversation({
    attendeeName: conv.attendee_name ?? "Them",
    attendeeHeadline: conv.attendee_headline,
    messages,
    rules,
    styleProfile: style?.profile_text ?? null,
  });

  await store.upsertConversation({
    id: chatId,
    category: t.category,
    priority: t.priority,
    summary: t.summary,
    triaged_at: new Date().toISOString(),
  });
  await store.logEvent("triaged", chatId, { category: t.category, priority: t.priority, model: t.model });

  if (!t.draft) return { triaged: true, category: t.category, drafted: false, auto_sent: false };

  const draft = await store.putDraft({
    chat_id: chatId,
    text: t.draft,
    model: t.model,
    rule_id: t.rule_id,
    rule_confidence: t.rule_confidence,
  });
  await store.logEvent("drafted", chatId, { draft_id: draft.id, rule_id: t.rule_id, rule_confidence: t.rule_confidence });

  // Trust ladder. Only reached when a rule matched; the default answer is "no".
  let auto_sent = false;
  if (t.rule_id) {
    const rule = rules.find((r) => r.id === t.rule_id);
    const decision = await canAutoSend(store, rule, t.rule_confidence);
    if (decision.allowed) {
      await deliver(chatId, draft.text);
      await store.resolveDraft(draft.id, "auto_sent");
      await recordOutbound(store, chatId, draft.text);
      await store.logEvent("auto_sent", chatId, { rule_id: t.rule_id, confidence: t.rule_confidence, text: draft.text });
      auto_sent = true;
    } else if (rule?.mode === "auto") {
      await store.logEvent("auto_send_blocked", chatId, { rule_id: t.rule_id, reason: decision.reason });
    }
  }
  return { triaged: true, category: t.category, drafted: true, auto_sent };
}

/** Send via Unipile, or simulate when Unipile is not configured (mock mode). */
export async function deliver(chatId: string, text: string): Promise<{ simulated: boolean; message_id?: string }> {
  if (!hasUnipile()) return { simulated: true };
  const res = await unipile.sendMessage(chatId, text);
  return { simulated: false, message_id: typeof res.message_id === "string" ? res.message_id : undefined };
}

/** Add a sent message to the transcript so it shows up immediately. */
export async function recordOutbound(store: Store, chatId: string, text: string, id?: string) {
  const sent_at = new Date().toISOString();
  await store.insertMessage({ id: id ?? `local-${crypto.randomUUID()}`, chat_id: chatId, is_me: true, sender_name: "Me", text, sent_at });
  await store.upsertConversation({ id: chatId, last_message_at: sent_at, last_message_preview: text.slice(0, 160) });
}

/**
 * Backfill: pull the most recent chats from Unipile and store their messages, rebuild the
 * style profile from the owner's own sent messages, then triage every conversation whose
 * last message is inbound (so the drafts already use the new profile).
 */
export async function backfill(chatLimit: number) {
  const store = getStore();
  const chats = await unipile.listChats(chatLimit);
  const sentTexts: string[] = [];
  const awaitingReply: string[] = [];

  for (const chat of chats) {
    const chatId = String(chat.id ?? "");
    if (!chatId) continue;
    const [rawMessages, attendees] = await Promise.all([unipile.listMessages(chatId, 30), unipile.listAttendees(chatId)]);
    const attendee = otherAttendee(attendees);
    const messages = rawMessages.map((r) => normalizeMessage(r, chatId)).sort((a, b) => a.sent_at.localeCompare(b.sent_at));

    for (const m of messages) {
      if (m.is_me && m.text) sentTexts.push(m.text);
      await ingest({ message: m, attendee }, { triage: false });
    }
    if (messages.length && !messages[messages.length - 1].is_me) awaitingReply.push(chatId);
  }

  const profile = await buildStyleProfile(sentTexts);
  await store.setStyleProfile(profile, sentTexts.length);
  await store.logEvent("style_profile_built", null, { samples: sentTexts.length, model: config.model });

  for (const chatId of awaitingReply) await triageAndDraft(store, chatId);
  return { chats: chats.length, triaged: awaitingReply.length, style_samples: sentTexts.length };
}
