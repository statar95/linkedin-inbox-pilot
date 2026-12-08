import { promises as fs } from "node:fs";
import path from "node:path";
import type { Conversation, Draft, EventRow, Message, Rule } from "../types";
import { QUEUE_LIMIT, TRANSCRIPT_LIMIT, type Store } from "./types";
import { isInQueue, sortQueue } from "./queue";
import { SEED_RULES } from "../rules";

// Mock-mode store: one JSON file under .data/. Fine for trying the app, not for production.

interface Db {
  conversations: Record<string, Conversation>;
  messages: Message[];
  drafts: Draft[];
  style: { profile_text: string; sample_count: number } | null;
  rules: Rule[];
  events: EventRow[];
}

const FILE = path.join(process.cwd(), ".data", "inbox.json");
const empty = (): Db => ({ conversations: {}, messages: [], drafts: [], style: null, rules: [], events: [] });

let chain: Promise<unknown> = Promise.resolve();

async function load(): Promise<Db> {
  try {
    return { ...empty(), ...JSON.parse(await fs.readFile(FILE, "utf8")) };
  } catch {
    // First run: start with the same example rules the SQL schema seeds.
    const db = empty();
    db.rules = SEED_RULES.map((r) => ({ ...r, id: crypto.randomUUID(), mode: "review", enabled: true, created_at: now() }));
    return db;
  }
}

async function save(db: Db) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2));
  await fs.rename(tmp, FILE);
}

/** Serialises read-modify-write cycles within this process. */
function tx<T>(fn: (db: Db) => T | Promise<T>, write = true): Promise<T> {
  const run = chain.then(async () => {
    const db = await load();
    const out = await fn(db);
    if (write) await save(db);
    return out;
  });
  chain = run.catch(() => undefined);
  return run;
}

const read = <T>(fn: (db: Db) => T) => tx(fn, false);
const now = () => new Date().toISOString();

export const fileStore: Store = {
  kind: "file",

  getConversation: (id) => read((db) => db.conversations[id] ?? null),

  upsertConversation: (c) =>
    tx((db) => {
      const prev = db.conversations[c.id];
      const defaults: Conversation = {
        id: c.id,
        attendee_name: null,
        attendee_headline: null,
        attendee_provider_id: null,
        last_message_at: null,
        last_message_preview: null,
        status: "inbox",
        snooze_until: null,
        category: null,
        priority: null,
        summary: null,
        triaged_at: null,
        created_at: now(),
      };
      db.conversations[c.id] = {
        ...defaults,
        ...prev,
        ...c,
      };
    }),

  insertMessage: (m) =>
    tx((db) => {
      if (db.messages.some((x) => x.id === m.id)) return false;
      db.messages.push(m);
      return true;
    }),

  listMessages: (chatId) =>
    read((db) =>
      db.messages
        .filter((m) => m.chat_id === chatId)
        .sort((a, b) => a.sent_at.localeCompare(b.sent_at))
        .slice(-TRANSCRIPT_LIMIT),
    ),

  putDraft: (d) =>
    tx((db) => {
      for (const x of db.drafts) {
        if (x.chat_id === d.chat_id && x.status === "pending") {
          x.status = "dismissed";
          x.resolved_at = now();
        }
      }
      const draft: Draft = { ...d, id: crypto.randomUUID(), status: "pending", created_at: now(), resolved_at: null };
      db.drafts.push(draft);
      return draft;
    }),

  getPendingDraft: (chatId) =>
    read((db) => db.drafts.findLast((d) => d.chat_id === chatId && d.status === "pending") ?? null),

  resolveDraft: (id, status, text) =>
    tx((db) => {
      const d = db.drafts.find((x) => x.id === id);
      if (!d) return;
      d.status = status;
      d.resolved_at = now();
      if (text !== undefined) d.text = text;
    }),

  listQueue: () =>
    read((db) => {
      const t = Date.now();
      const convs = sortQueue(Object.values(db.conversations).filter((c) => isInQueue(c, t))).slice(0, QUEUE_LIMIT);
      return convs.map((conversation) => ({
        conversation,
        messages: db.messages
          .filter((m) => m.chat_id === conversation.id)
          .sort((a, b) => a.sent_at.localeCompare(b.sent_at))
          .slice(-TRANSCRIPT_LIMIT),
        draft: db.drafts.findLast((d) => d.chat_id === conversation.id && d.status === "pending") ?? null,
      }));
    }),

  getStyleProfile: () => read((db) => db.style),
  setStyleProfile: (profile_text, sample_count) =>
    tx((db) => {
      db.style = { profile_text, sample_count };
    }),

  listRules: () => read((db) => [...db.rules].sort((a, b) => a.created_at.localeCompare(b.created_at))),

  upsertRule: (r) =>
    tx((db) => {
      const i = r.id ? db.rules.findIndex((x) => x.id === r.id) : -1;
      if (i >= 0) {
        db.rules[i] = { ...db.rules[i], ...r } as Rule;
        return db.rules[i];
      }
      const rule: Rule = {
        id: crypto.randomUUID(),
        mode: "review",
        enabled: true,
        created_at: now(),
        ...r,
      };
      db.rules.push(rule);
      return rule;
    }),

  deleteRule: (id) =>
    tx((db) => {
      db.rules = db.rules.filter((r) => r.id !== id);
    }),

  logEvent: (kind, chatId, detail) =>
    tx((db) => {
      db.events.push({ id: crypto.randomUUID(), kind, chat_id: chatId, detail: detail ?? null, created_at: now() });
      if (db.events.length > 2000) db.events = db.events.slice(-2000);
    }),

  listEvents: (limit) => read((db) => db.events.slice(-limit).reverse()),

  countEventsSince: (kind, since) =>
    read((db) => db.events.filter((e) => e.kind === kind && e.created_at >= since).length),

  lastEventAt: (kinds) =>
    read((db) => db.events.findLast((e) => kinds.includes(e.kind))?.created_at ?? null),
};
