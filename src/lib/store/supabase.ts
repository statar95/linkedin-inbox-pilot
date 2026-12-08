import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "../config";
import type { Conversation, Draft, EventRow, Message, Rule } from "../types";
import { QUEUE_LIMIT, TRANSCRIPT_LIMIT, type Store } from "./types";
import { sortQueue } from "./queue";

let client: SupabaseClient | null = null;
function db(): SupabaseClient {
  client ??= createClient(config.supabaseUrl, config.supabaseKey, { auth: { persistSession: false } });
  return client;
}

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`Supabase ${what}: ${res.error.message}`);
  return res.data;
}

const now = () => new Date().toISOString();

export const supabaseStore: Store = {
  kind: "supabase",

  async getConversation(id) {
    const res = await db().from("conversations").select("*").eq("id", id).maybeSingle();
    return check(res, "getConversation") as Conversation | null;
  },

  async upsertConversation(c) {
    check(await db().from("conversations").upsert(c, { onConflict: "id" }), "upsertConversation");
  },

  async insertMessage(m) {
    const res = await db().from("messages").upsert(m, { onConflict: "id", ignoreDuplicates: true }).select("id");
    return (check(res, "insertMessage") ?? []).length > 0;
  },

  async listMessages(chatId) {
    const res = await db()
      .from("messages")
      .select("id, chat_id, is_me, sender_name, text, sent_at")
      .eq("chat_id", chatId)
      .order("sent_at", { ascending: false })
      .limit(TRANSCRIPT_LIMIT);
    return (check(res, "listMessages") as Message[]).reverse();
  },

  async putDraft(d) {
    check(
      await db()
        .from("drafts")
        .update({ status: "dismissed", resolved_at: now() })
        .eq("chat_id", d.chat_id)
        .eq("status", "pending"),
      "putDraft(clear)",
    );
    const res = await db().from("drafts").insert({ ...d, status: "pending" }).select("*").single();
    return check(res, "putDraft") as Draft;
  },

  async getPendingDraft(chatId) {
    const res = await db()
      .from("drafts")
      .select("*")
      .eq("chat_id", chatId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return check(res, "getPendingDraft") as Draft | null;
  },

  async resolveDraft(id, status, text) {
    const patch: Partial<Draft> = { status, resolved_at: now() };
    if (text !== undefined) patch.text = text;
    check(await db().from("drafts").update(patch).eq("id", id), "resolveDraft");
  },

  async listQueue() {
    const res = await db()
      .from("conversations")
      .select("*")
      .or(`status.eq.inbox,and(status.eq.snoozed,snooze_until.lte.${now()})`)
      .order("last_message_at", { ascending: false })
      .limit(QUEUE_LIMIT);
    const convs = sortQueue(check(res, "listQueue") as Conversation[]);
    if (!convs.length) return [];
    const ids = convs.map((c) => c.id);

    const [msgs, drafts] = await Promise.all([
      db().from("messages").select("id, chat_id, is_me, sender_name, text, sent_at").in("chat_id", ids).order("sent_at"),
      db().from("drafts").select("*").in("chat_id", ids).eq("status", "pending").order("created_at"),
    ]);
    const byChat = new Map<string, Message[]>();
    for (const m of check(msgs, "listQueue(messages)") as Message[]) {
      const list = byChat.get(m.chat_id) ?? [];
      list.push(m);
      byChat.set(m.chat_id, list);
    }
    const draftByChat = new Map<string, Draft>();
    for (const d of check(drafts, "listQueue(drafts)") as Draft[]) draftByChat.set(d.chat_id, d);

    return convs.map((conversation) => ({
      conversation,
      messages: (byChat.get(conversation.id) ?? []).slice(-TRANSCRIPT_LIMIT),
      draft: draftByChat.get(conversation.id) ?? null,
    }));
  },

  async getStyleProfile() {
    const res = await db().from("style_profile").select("profile_text, sample_count").eq("id", 1).maybeSingle();
    return check(res, "getStyleProfile") as { profile_text: string; sample_count: number } | null;
  },

  async setStyleProfile(profile_text, sample_count) {
    check(
      await db().from("style_profile").upsert({ id: 1, profile_text, sample_count, updated_at: now() }),
      "setStyleProfile",
    );
  },

  async listRules() {
    const res = await db().from("rules").select("*").order("created_at");
    return check(res, "listRules") as Rule[];
  },

  async upsertRule(r) {
    const res = r.id
      ? await db().from("rules").update(r).eq("id", r.id).select("*").single()
      : await db().from("rules").insert(r).select("*").single();
    return check(res, "upsertRule") as Rule;
  },

  async deleteRule(id) {
    check(await db().from("rules").delete().eq("id", id), "deleteRule");
  },

  async logEvent(kind, chatId, detail) {
    // Logging must never break the pipeline, but a failure is still worth seeing.
    const { error } = await db().from("events").insert({ kind, chat_id: chatId, detail: detail ?? null });
    if (error) console.error("event log failed:", error.message);
  },

  async listEvents(limit) {
    const res = await db().from("events").select("*").order("created_at", { ascending: false }).limit(limit);
    return check(res, "listEvents") as EventRow[];
  },

  async countEventsSince(kind, since) {
    const res = await db().from("events").select("id", { count: "exact", head: true }).eq("kind", kind).gte("created_at", since);
    if (res.error) throw new Error(`Supabase countEventsSince: ${res.error.message}`);
    return res.count ?? 0;
  },

  async lastEventAt(kinds) {
    const res = await db()
      .from("events")
      .select("created_at")
      .in("kind", kinds)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (check(res, "lastEventAt") as { created_at: string } | null)?.created_at ?? null;
  },
};
