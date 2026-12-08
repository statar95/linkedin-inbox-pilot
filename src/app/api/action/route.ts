import { NextResponse } from "next/server";
import { deliver, recordOutbound } from "@/lib/pipeline";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

type Action = "send" | "archive" | "dismiss" | "snooze";
const ACTIONS: Action[] = ["send", "archive", "dismiss", "snooze"];
const SNOOZE_MS = 24 * 3600 * 1000;

// Every human action from the queue. Sending and archiving are deliberately separate:
// a sent reply stays on screen in the transcript until you press `e`.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { chat_id?: string; action?: Action; text?: string };
  const { chat_id, action } = body;
  if (!chat_id || !action || !ACTIONS.includes(action)) {
    return NextResponse.json({ error: "chat_id and a valid action are required" }, { status: 400 });
  }

  const store = getStore();
  const conv = await store.getConversation(chat_id);
  if (!conv) return NextResponse.json({ error: "unknown conversation" }, { status: 404 });
  const draft = await store.getPendingDraft(chat_id);

  try {
    switch (action) {
      case "send": {
        const text = (body.text ?? draft?.text ?? "").trim();
        if (!text) return NextResponse.json({ error: "nothing to send" }, { status: 400 });
        const sent = await deliver(chat_id, text);
        await recordOutbound(store, chat_id, text, sent.message_id);
        if (draft) await store.resolveDraft(draft.id, text === draft.text.trim() ? "sent" : "edited_sent", text);
        await store.logEvent("sent", chat_id, { draft_id: draft?.id ?? null, simulated: sent.simulated, edited: !!draft && text !== draft.text.trim() });
        return NextResponse.json({ ok: true, simulated: sent.simulated });
      }
      case "archive":
        await store.upsertConversation({ id: chat_id, status: "archived", snooze_until: null });
        await store.logEvent("archived", chat_id);
        break;
      case "dismiss":
        if (draft) await store.resolveDraft(draft.id, "dismissed");
        await store.logEvent("dismissed", chat_id, { draft_id: draft?.id ?? null });
        break;
      case "snooze": {
        const until = new Date(Date.now() + SNOOZE_MS).toISOString();
        await store.upsertConversation({ id: chat_id, status: "snoozed", snooze_until: until });
        await store.logEvent("snoozed", chat_id, { until });
        break;
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const error = (e as Error).message;
    await store.logEvent("error", chat_id, { where: `action:${action}`, error });
    return NextResponse.json({ error }, { status: 502 });
  }
}
