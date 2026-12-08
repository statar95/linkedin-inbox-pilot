import { NextResponse } from "next/server";
import { config, hasUnipile } from "@/lib/config";
import { ingest } from "@/lib/pipeline";
import { hasValidSecret } from "@/lib/secret";
import { getStore } from "@/lib/store";
import { normalizeMessage, otherAttendee, unipile } from "@/lib/unipile";

export const dynamic = "force-dynamic";

// Unipile "new message" webhook. Reads arrive here; the app never polls LinkedIn.
export async function POST(req: Request) {
  if (!hasValidSecret(req)) return NextResponse.json({ error: "bad secret" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const store = getStore();
  const accountId = typeof body.account_id === "string" ? body.account_id : "";
  if (config.unipileAccountId && accountId && accountId !== config.unipileAccountId) {
    return NextResponse.json({ ignored: "different account" });
  }
  if (!body.chat_id) return NextResponse.json({ ignored: "not a message event" });

  const message = normalizeMessage(body);
  await store.logEvent("webhook_received", message.chat_id, { event: body.event ?? null, message_id: message.id });

  let attendee: { name?: string; headline?: string; provider_id?: string } = {
    name: message.sender_name ?? undefined,
    provider_id: message.sender_provider_id,
  };
  // Headlines are not in the webhook body. Fetch them once per conversation.
  if (!message.is_me && hasUnipile()) {
    const existing = await store.getConversation(message.chat_id);
    if (!existing?.attendee_headline) {
      try {
        attendee = { ...attendee, ...otherAttendee(await unipile.listAttendees(message.chat_id)) };
      } catch (e) {
        console.warn("attendee lookup failed:", (e as Error).message);
      }
    }
  }

  try {
    const result = await ingest({ message, attendee });
    return NextResponse.json(result);
  } catch (e) {
    const error = (e as Error).message;
    await store.logEvent("error", message.chat_id, { where: "webhook", error });
    // 200 so Unipile does not retry a message we already stored; the error is in the events log.
    return NextResponse.json({ ok: false, error });
  }
}
