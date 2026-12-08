"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Category, QueueItem } from "@/lib/types";

const CATEGORY_STYLE: Record<Category, string> = {
  needs_reply: "bg-emerald-500/15 text-emerald-300",
  decline: "bg-amber-500/15 text-amber-300",
  fyi: "bg-sky-500/15 text-sky-300",
  spam: "bg-neutral-700/40 text-neutral-400",
};
const CATEGORY_LABEL: Record<Category, string> = {
  needs_reply: "needs reply",
  decline: "decline",
  fyi: "FYI",
  spam: "spam",
};

export const SHORTCUTS: [string, string][] = [
  ["j / k", "Next / previous conversation"],
  ["Enter", "Edit the draft"],
  ["⌘ Enter", "Send (works while editing too)"],
  ["Esc", "Stop editing / close this overlay"],
  ["e", "Archive (sending does not archive)"],
  ["x", "Dismiss the draft"],
  ["Shift H", "Snooze 24 hours"],
  ["?", "Show shortcuts"],
];

type Action = "send" | "archive" | "dismiss" | "snooze";

function ago(iso: string | null): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export default function Queue({ initial, ruleNames }: { initial: QueueItem[]; ruleNames: Record<string, string> }) {
  const [items, setItems] = useState(initial);
  // Times depend on the browser's clock and locale, so they render only after hydration.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [selectedId, setSelectedId] = useState<string | null>(initial[0]?.conversation.id ?? null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);

  const idx = Math.max(0, items.findIndex((i) => i.conversation.id === selectedId));
  const current = items[idx] ?? null;
  const draftText = current ? (edits[current.conversation.id] ?? current.draft?.text ?? "") : "";

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2500);
  }, []);

  // Refresh from our own server (never from LinkedIn), keeping the selection and local edits.
  const refresh = useCallback(async () => {
    const res = await fetch("/api/queue", { cache: "no-store" });
    if (!res.ok) return;
    const { items: fresh } = (await res.json()) as { items: QueueItem[] };
    setItems(fresh);
    setSelectedId((id) => (id && fresh.some((i) => i.conversation.id === id) ? id : (fresh[0]?.conversation.id ?? null)));
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => !editing && refresh(), 20_000);
    const onFocus = () => !editing && refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [editing, refresh]);

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight });
  }, [selectedId, current?.messages.length]);

  useEffect(() => {
    if (editing) {
      const el = textareaRef.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing]);

  const removeCurrent = useCallback(() => {
    if (!current) return;
    const next = items[idx + 1] ?? items[idx - 1] ?? null;
    setItems((xs) => xs.filter((x) => x.conversation.id !== current.conversation.id));
    setSelectedId(next?.conversation.id ?? null);
  }, [current, idx, items]);

  const act = useCallback(
    async (action: Action) => {
      if (!current || busy) return;
      const chatId = current.conversation.id;
      const text = draftText.trim();
      if (action === "send" && !text) return flash("Nothing to send");
      if (action === "dismiss" && !current.draft && !edits[chatId]) return;

      setBusy(true);
      try {
        const res = await fetch("/api/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, action, text: action === "send" ? text : undefined }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? res.statusText);

        if (action === "send") {
          // Sent, but NOT archived: the reply stays visible in the transcript until you press e.
          setItems((xs) =>
            xs.map((x) =>
              x.conversation.id === chatId
                ? {
                    ...x,
                    draft: null,
                    messages: [
                      ...x.messages,
                      { id: `sent-${Date.now()}`, chat_id: chatId, is_me: true, sender_name: "Me", text, sent_at: new Date().toISOString() },
                    ],
                  }
                : x,
            ),
          );
          setEdits(({ [chatId]: _, ...rest }) => rest);
          setEditing(false);
          flash(data.simulated ? "Sent (simulated, Unipile not configured). Press e to archive." : "Sent. Press e to archive.");
        } else if (action === "dismiss") {
          setItems((xs) => xs.map((x) => (x.conversation.id === chatId ? { ...x, draft: null } : x)));
          setEdits(({ [chatId]: _, ...rest }) => rest);
          setEditing(false);
          flash("Draft dismissed");
        } else {
          removeCurrent();
          setEditing(false);
          flash(action === "archive" ? "Archived" : "Snoozed for 24h");
        }
      } catch (e) {
        flash(`Failed: ${(e as Error).message}`);
      } finally {
        setBusy(false);
      }
    },
    [busy, current, draftText, edits, flash, removeCurrent],
  );

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      const meta = ev.metaKey || ev.ctrlKey;
      if (meta && ev.key === "Enter") {
        ev.preventDefault();
        act("send");
        return;
      }
      if (ev.key === "Escape") {
        if (help) setHelp(false);
        else if (editing) {
          setEditing(false);
          textareaRef.current?.blur();
        }
        return;
      }
      const target = ev.target as HTMLElement | null;
      if (editing || target?.closest("input, textarea, [contenteditable]") || meta || ev.altKey) return;

      const move = (d: number) => {
        const next = items[Math.min(items.length - 1, Math.max(0, idx + d))];
        if (next) setSelectedId(next.conversation.id);
      };
      switch (ev.key) {
        case "j":
        case "ArrowDown":
          move(1);
          break;
        case "k":
        case "ArrowUp":
          move(-1);
          break;
        case "Enter":
          if (current) setEditing(true);
          break;
        case "e":
          act("archive");
          break;
        case "x":
          act("dismiss");
          break;
        case "H":
          act("snooze");
          break;
        case "?":
          setHelp((h) => !h);
          break;
        default:
          return;
      }
      ev.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [act, current, editing, help, idx, items]);

  return (
    <div className="relative flex h-full">
      {/* List */}
      <aside className="w-96 shrink-0 overflow-y-auto border-r border-neutral-800">
        {items.length === 0 && (
          <div className="p-6 text-sm text-neutral-500">
            Inbox zero. In mock mode, run <code className="text-neutral-300">npm run mock</code> to fire three test DMs.
          </div>
        )}
        {items.map((item, i) => {
          const c = item.conversation;
          const active = i === idx;
          return (
            <button
              key={c.id}
              onClick={() => setSelectedId(c.id)}
              className={`block w-full border-l-2 px-4 py-3 text-left ${
                active ? "border-l-neutral-100 bg-neutral-900" : "border-l-transparent hover:bg-neutral-900/50"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className={`truncate text-sm ${c.priority === 1 ? "font-semibold text-neutral-100" : "text-neutral-200"}`}>
                  {c.attendee_name ?? "Unknown"}
                </span>
                {c.category && (
                  <span className={`shrink-0 rounded px-1.5 py-px text-[10px] font-medium ${CATEGORY_STYLE[c.category]}`}>
                    {CATEGORY_LABEL[c.category]}
                  </span>
                )}
                {item.draft && <span className="shrink-0 text-[10px] text-neutral-500">draft</span>}
                <span className="ml-auto shrink-0 text-[11px] text-neutral-500">{mounted && ago(c.last_message_at)}</span>
              </div>
              <div className="mt-0.5 truncate text-xs text-neutral-500">{c.summary ?? c.last_message_preview}</div>
            </button>
          );
        })}
      </aside>

      {/* Detail */}
      <section className="flex min-w-0 flex-1 flex-col">
        {current ? (
          <>
            <div className="border-b border-neutral-800 px-6 py-3">
              <div className="flex items-baseline gap-3">
                <h2 className="text-base font-semibold text-neutral-100">{current.conversation.attendee_name ?? "Unknown"}</h2>
                <span className="truncate text-xs text-neutral-500">{current.conversation.attendee_headline}</span>
              </div>
              {current.conversation.summary && <p className="mt-0.5 text-sm text-neutral-400">{current.conversation.summary}</p>}
            </div>

            <div ref={transcriptRef} className="flex-1 space-y-2 overflow-y-auto px-6 py-4">
              {current.messages.map((m) => (
                <div key={m.id} className={`flex ${m.is_me ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[75%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                      m.is_me ? "bg-neutral-100 text-neutral-900" : "bg-neutral-900 text-neutral-200"
                    }`}
                  >
                    {m.text}
                    <div className={`mt-1 text-[10px] ${m.is_me ? "text-neutral-500" : "text-neutral-600"}`}>
                      {mounted && new Date(m.sent_at).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-neutral-800 px-6 py-4">
              <div className="mb-2 flex items-center gap-2 text-[11px] text-neutral-500">
                <span>Draft</span>
                {current.draft?.rule_id && (
                  <span className="rounded bg-fuchsia-500/15 px-1.5 py-px text-fuchsia-300">
                    rule: {ruleNames[current.draft.rule_id] ?? "deleted rule"} · confidence {current.draft.rule_confidence?.toFixed(2) ?? "?"}
                  </span>
                )}
                {current.draft?.model && <span className="ml-auto">{current.draft.model}</span>}
              </div>
              {draftText || editing ? (
                <textarea
                  ref={textareaRef}
                  value={draftText}
                  readOnly={!editing}
                  onFocus={() => setEditing(true)}
                  onChange={(e) => setEdits((x) => ({ ...x, [current.conversation.id]: e.target.value }))}
                  rows={4}
                  className={`w-full resize-none rounded-md border bg-neutral-900 px-3 py-2 text-sm outline-none ${
                    editing ? "border-neutral-500" : "border-neutral-800 text-neutral-300"
                  }`}
                />
              ) : (
                <p className="text-sm text-neutral-600">No draft. Press Enter to write one.</p>
              )}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-500">
                <span><kbd>Enter</kbd> edit</span>
                <span><kbd>⌘</kbd><kbd>Enter</kbd> send</span>
                <span><kbd>e</kbd> archive</span>
                <span><kbd>x</kbd> dismiss</span>
                <span><kbd>⇧</kbd><kbd>H</kbd> snooze</span>
                <span><kbd>?</kbd> all shortcuts</span>
                {busy && <span className="text-neutral-300">working…</span>}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-neutral-600">Nothing selected</div>
        )}
      </section>

      {toast && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 rounded-md bg-neutral-100 px-3 py-1.5 text-sm text-neutral-900 shadow-lg">
          {toast}
        </div>
      )}

      {help && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60" onClick={() => setHelp(false)}>
          <div className="w-96 rounded-lg border border-neutral-800 bg-neutral-950 p-5" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-3 text-sm font-semibold text-neutral-100">Keyboard shortcuts</h3>
            <dl className="space-y-1.5 text-sm">
              {SHORTCUTS.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="font-mono text-neutral-300">{k}</dt>
                  <dd className="text-neutral-400">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
