import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import type { Rule } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ rules: await getStore().listRules() });
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Partial<Rule>;
  const name = b.name?.trim();
  const when_text = b.when_text?.trim();
  const do_text = b.do_text?.trim();
  if (!name || !when_text || !do_text) {
    return NextResponse.json({ error: "name, when_text and do_text are required" }, { status: 400 });
  }
  const rule: Partial<Rule> & { name: string; when_text: string; do_text: string } = { name, when_text, do_text };
  if (b.id) rule.id = b.id;
  if (b.mode === "review" || b.mode === "auto") rule.mode = b.mode;
  if (typeof b.enabled === "boolean") rule.enabled = b.enabled;
  return NextResponse.json({ rule: await getStore().upsertRule(rule) });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await getStore().deleteRule(id);
  return NextResponse.json({ ok: true });
}
