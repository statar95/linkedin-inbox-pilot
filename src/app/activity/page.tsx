import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const TONE: Record<string, string> = {
  sent: "text-emerald-300",
  auto_sent: "text-fuchsia-300",
  auto_send_blocked: "text-amber-300",
  error: "text-rose-400",
};

// The audit log. Every send, auto-send and blocked auto-send is here.
export default async function Activity() {
  const events = await getStore().listEvents(200);
  return (
    <div className="h-full overflow-y-auto px-6 py-5">
      <h1 className="mb-4 text-sm font-semibold text-neutral-100">Activity</h1>
      {events.length === 0 && <p className="text-sm text-neutral-500">Nothing yet. Run <code>npm run mock</code>.</p>}
      <table className="w-full text-left text-xs">
        <tbody>
          {events.map((e) => (
            <tr key={e.id} className="border-b border-neutral-900 align-top">
              <td className="whitespace-nowrap py-1.5 pr-4 text-neutral-500">{new Date(e.created_at).toLocaleString()}</td>
              <td className={`whitespace-nowrap py-1.5 pr-4 font-mono ${TONE[e.kind] ?? "text-neutral-300"}`}>{e.kind}</td>
              <td className="whitespace-nowrap py-1.5 pr-4 font-mono text-neutral-500">{e.chat_id ?? ""}</td>
              <td className="py-1.5 font-mono text-neutral-400">{e.detail ? JSON.stringify(e.detail) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
