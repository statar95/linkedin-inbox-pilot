"use client";

import { useState } from "react";
import type { Rule } from "@/lib/types";

const input = "w-full rounded-md border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm outline-none focus:border-neutral-600";

export default function RulesEditor({ initial }: { initial: Rule[] }) {
  const [rules, setRules] = useState(initial);
  const [form, setForm] = useState({ name: "", when_text: "", do_text: "" });
  const [error, setError] = useState<string | null>(null);

  async function save(rule: Partial<Rule>) {
    setError(null);
    const res = await fetch("/api/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error ?? "Save failed");
    const saved = data.rule as Rule;
    setRules((rs) => (rs.some((r) => r.id === saved.id) ? rs.map((r) => (r.id === saved.id ? saved : r)) : [...rs, saved]));
    return saved;
  }

  async function remove(id: string) {
    const res = await fetch(`/api/rules?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setRules((rs) => rs.filter((r) => r.id !== id));
  }

  return (
    <div className="mt-6 space-y-3">
      {rules.map((r) => (
        <div key={r.id} className={`rounded-lg border border-neutral-800 p-4 ${r.enabled ? "" : "opacity-50"}`}>
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-medium text-neutral-100">{r.name}</h3>
            <span
              className={`rounded px-1.5 py-px text-[10px] font-medium ${
                r.mode === "auto" ? "bg-fuchsia-500/15 text-fuchsia-300" : "bg-neutral-800 text-neutral-400"
              }`}
            >
              {r.mode}
            </span>
            <div className="ml-auto flex gap-3 text-xs text-neutral-400">
              <button
                className="hover:text-neutral-100"
                onClick={() => {
                  if (r.mode === "review" && !confirm(`Let "${r.name}" send replies without you? It is still gated by confidence and the daily cap.`)) return;
                  save({ ...r, mode: r.mode === "auto" ? "review" : "auto" });
                }}
              >
                {r.mode === "auto" ? "Back to review" : "Promote to auto"}
              </button>
              <button className="hover:text-neutral-100" onClick={() => save({ ...r, enabled: !r.enabled })}>
                {r.enabled ? "Disable" : "Enable"}
              </button>
              <button className="hover:text-rose-300" onClick={() => remove(r.id)}>
                Delete
              </button>
            </div>
          </div>
          <p className="mt-2 text-sm text-neutral-400">
            <span className="text-neutral-500">When</span> {r.when_text}
          </p>
          <p className="text-sm text-neutral-400">
            <span className="text-neutral-500">Do</span> {r.do_text}
          </p>
        </div>
      ))}

      <form
        className="space-y-2 rounded-lg border border-dashed border-neutral-800 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save(form)) setForm({ name: "", when_text: "", do_text: "" });
        }}
      >
        <h3 className="text-sm font-medium text-neutral-300">New rule (starts in review)</h3>
        <input className={input} placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input
          className={input}
          placeholder="When… e.g. someone asks me for an introduction"
          value={form.when_text}
          onChange={(e) => setForm({ ...form, when_text: e.target.value })}
        />
        <input
          className={input}
          placeholder="Do… e.g. ask for a short blurb I can forward on"
          value={form.do_text}
          onChange={(e) => setForm({ ...form, do_text: e.target.value })}
        />
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <button className="rounded-md bg-neutral-100 px-3 py-1.5 text-sm font-medium text-neutral-900 hover:bg-white">Add rule</button>
      </form>
    </div>
  );
}
