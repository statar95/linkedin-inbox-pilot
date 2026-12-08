import { NextResponse } from "next/server";
import { hasUnipile } from "@/lib/config";
import { backfill } from "@/lib/pipeline";
import { hasValidSecret } from "@/lib/secret";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// One-off backfill: /api/sync?secret=WEBHOOK_SECRET&chats=25
// Stores recent conversations, builds the style profile, triages what is awaiting a reply.
async function handle(req: Request) {
  if (!hasValidSecret(req)) return NextResponse.json({ error: "bad secret" }, { status: 401 });
  if (!hasUnipile()) return NextResponse.json({ error: "Unipile is not configured" }, { status: 400 });
  const n = Number(new URL(req.url).searchParams.get("chats") ?? 25);
  const chats = Math.min(100, Math.max(1, Number.isFinite(n) ? n : 25));
  try {
    return NextResponse.json(await backfill(chats));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

export const GET = handle;
export const POST = handle;
