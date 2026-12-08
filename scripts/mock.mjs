#!/usr/bin/env node
// Fires three fake LinkedIn DMs at the local webhook, shaped like Unipile's payloads.
// Usage: npm run dev   (in one terminal)
//        npm run mock  (in another)
// Message ids are fixed, so re-running is a no-op. To start over: rm -rf .data
// Env: MOCK_URL (default http://localhost:3000), WEBHOOK_SECRET (read from .env.local if present).

import { readFileSync } from "node:fs";

function envFromFile(file) {
  try {
    return Object.fromEntries(
      readFileSync(file, "utf8")
        .split("\n")
        .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
        .filter(Boolean)
        .map(([, k, v]) => [k, v.replace(/^["']|["']$/g, "")]),
    );
  } catch {
    return {};
  }
}

const fileEnv = envFromFile(".env.local");
const base = process.env.MOCK_URL || "http://localhost:3000";
const secret = process.env.WEBHOOK_SECRET || fileEnv.WEBHOOK_SECRET || "local-dev-secret";

const dms = [
  {
    label: "cold pitch",
    chat_id: "mock-chat-cold-pitch",
    sender: { attendee_name: "Jordan Placeholder", attendee_provider_id: "mock-provider-1" },
    message:
      "Hi! I run growth at a B2B analytics startup. Our platform is a reporting product that helps teams like yours cut reporting time by 40%. Would you be open to a quick call next week so I can book a demo for you?",
  },
  {
    label: "spam",
    chat_id: "mock-chat-spam",
    sender: { attendee_name: "Growth Rocket Services", attendee_provider_id: "mock-provider-2" },
    message:
      "Congratulations on your profile! We GUARANTEE 10,000 new followers in 30 days. Limited-time offer, click here to claim your spot.",
  },
  {
    label: "friend asking for an intro",
    chat_id: "mock-chat-friend-intro",
    sender: { attendee_name: "Robin Example", attendee_provider_id: "mock-provider-3" },
    message:
      "Hey! Hope you're well. I saw you know the team at that climate-data company you mentioned last time we caught up. Could you introduce me to their head of partnerships? Happy to send a short blurb you can forward.",
  },
];

console.log(`Posting ${dms.length} mock DMs to ${base}/api/webhooks/unipile\n`);
let failed = 0;
for (const [i, dm] of dms.entries()) {
  const body = {
    event: "message_received",
    account_id: "mock-account",
    account_type: "LINKEDIN",
    chat_id: dm.chat_id,
    message_id: `mock-message-${i}`,
    message: dm.message,
    sender: dm.sender,
    is_sender: false,
    timestamp: new Date(Date.now() - (dms.length - i) * 60_000).toISOString(),
  };
  try {
    const res = await fetch(`${base}/api/webhooks/unipile?secret=${encodeURIComponent(secret)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || out.ok === false) failed++;
    console.log(`  ${res.ok ? "ok " : "ERR"} ${dm.label.padEnd(28)} ${JSON.stringify(out)}`);
  } catch (e) {
    failed++;
    console.log(`  ERR ${dm.label.padEnd(28)} ${e.message}`);
  }
}

if (failed) {
  console.log(`\n${failed} failed. Is \`npm run dev\` running, and does WEBHOOK_SECRET match?`);
  process.exit(1);
}
console.log(`\nDone. Open ${base} and press ? for shortcuts.`);
