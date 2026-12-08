// Triage, drafting and the style profile. With no ANTHROPIC_API_KEY every function
// falls back to canned, keyword-based output so mock mode works with nothing configured.

import Anthropic from "@anthropic-ai/sdk";
import { config, hasClaude } from "./config";
import type { Category, Message, Rule } from "./types";
import { CATEGORIES } from "./types";

export interface Triage {
  category: Category;
  priority: 1 | 2 | 3;
  summary: string;
  draft: string; // empty when no reply is warranted
  rule_id: string | null;
  rule_confidence: number | null;
  model: string;
}

interface TriageInput {
  attendeeName: string;
  attendeeHeadline: string | null;
  messages: Message[];
  rules: Rule[];
  styleProfile: string | null;
}

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic({ apiKey: config.anthropicKey }));

const TRIAGE_TOOL = {
  name: "record_triage",
  description: "Record the triage decision and reply draft for this LinkedIn conversation.",
  input_schema: {
    type: "object" as const,
    properties: {
      category: {
        type: "string",
        enum: CATEGORIES,
        description:
          "needs_reply: a real person expecting a real answer. fyi: no reply needed. spam: automated or mass outreach. decline: a pitch or ask to turn down politely.",
      },
      priority: { type: "integer", enum: [1, 2, 3], description: "1 high, 2 normal, 3 low" },
      summary: { type: "string", description: "One line, max 15 words, what they want." },
      draft: {
        type: "string",
        description: "Reply in the owner's voice. Empty string for fyi and spam. Plain text, no sign-off unless the style profile uses one.",
      },
      rule_id: { type: ["string", "null"], description: "id of the ONE rule that clearly applies, else null." },
      rule_confidence: { type: ["number", "null"], description: "0..1 confidence that rule applies; null if no rule." },
    },
    required: ["category", "priority", "summary", "draft", "rule_id", "rule_confidence"],
  },
};

function transcript(messages: Message[], attendeeName: string): string {
  return messages
    .slice(-20)
    .map((m) => `${m.is_me ? "ME" : attendeeName}: ${m.text}`)
    .join("\n");
}

export async function triageConversation(input: TriageInput): Promise<Triage> {
  if (!hasClaude()) return cannedTriage(input);

  const rules = input.rules.filter((r) => r.enabled);
  const system = [
    `You triage LinkedIn direct messages for ${config.ownerName} and draft replies in their voice.`,
    config.ownerContext && `About them: ${config.ownerContext}`,
    input.styleProfile
      ? `Their writing style, learned from their own sent messages:\n${input.styleProfile}`
      : "Write short, warm, direct replies. No corporate filler.",
    rules.length
      ? `Rules they have written (When -> Do). If exactly one clearly applies, follow its Do in the draft and return its id:\n${rules
          .map((r) => `- id=${r.id} | When: ${r.when_text} | Do: ${r.do_text}`)
          .join("\n")}`
      : "There are no rules.",
    "Never invent facts, commitments, prices or dates the owner has not given. If a reply needs information you do not have, write the draft so the owner can fill it in, marked like [time].",
    "Always call record_triage exactly once.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const res = await anthropic().messages.create({
    model: config.model,
    max_tokens: 1024,
    system,
    tools: [TRIAGE_TOOL],
    tool_choice: { type: "tool", name: TRIAGE_TOOL.name },
    messages: [
      {
        role: "user",
        content: `Conversation with ${input.attendeeName}${input.attendeeHeadline ? ` (${input.attendeeHeadline})` : ""}:\n\n${transcript(
          input.messages,
          input.attendeeName,
        )}`,
      },
    ],
  });

  const block = res.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") throw new Error("Claude returned no triage");
  const out = block.input as Partial<Triage>;
  const category = CATEGORIES.includes(out.category as Category) ? (out.category as Category) : "needs_reply";
  const ruleId = out.rule_id && rules.some((r) => r.id === out.rule_id) ? out.rule_id : null;
  return {
    category,
    priority: ([1, 2, 3] as const).find((p) => p === out.priority) ?? 2,
    summary: String(out.summary ?? "").slice(0, 200),
    draft: category === "spam" || category === "fyi" ? "" : String(out.draft ?? "").trim(),
    rule_id: ruleId,
    rule_confidence: ruleId && typeof out.rule_confidence === "number" ? Math.max(0, Math.min(1, out.rule_confidence)) : null,
    model: config.model,
  };
}

export async function buildStyleProfile(sentTexts: string[]): Promise<string> {
  if (!hasClaude() || sentTexts.length === 0) return CANNED_STYLE;
  const sample = sentTexts.slice(0, 80).map((t, i) => `${i + 1}. ${t.replace(/\s+/g, " ").slice(0, 400)}`);
  const res = await anthropic().messages.create({
    model: config.model,
    max_tokens: 600,
    messages: [
      {
        role: "user",
        content: `Here are LinkedIn messages one person sent. Write a style profile another writer could follow to sound like them: 6-10 terse bullets on length, greeting, sign-off, tone, punctuation, capitalisation and recurring phrases. Describe; do not quote anything that identifies a person or company.\n\n${sample.join(
          "\n",
        )}`,
      },
    ],
  });
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
  return text || CANNED_STYLE;
}

// ---------------------------------------------------------------------------
// Canned fallback (no API key). Deliberately simple and obviously labelled.

const CANNED_STYLE = [
  "- Short: one to three sentences.",
  "- Opens with the person's first name, no 'Dear'.",
  "- Friendly and direct, no exclamation marks.",
  "- No sign-off.",
].join("\n");

const SPAM = /\b(guarantee[d]?|followers|crypto|limited[- ]time|100x|passive income|click here|seo services)\b/i;
const PITCH = /\b(our (platform|agency|tool|solution)|book a (demo|call)|quick call|lead gen|outsourc\w*|we help (companies|founders|teams))\b/i;
const ASK = /\b(intro(duce|duction)?|coffee|catch up|advice|could you|would you|can you)\b|\?/i;

function cannedTriage(input: TriageInput): Triage {
  const inbound = input.messages.filter((m) => !m.is_me).map((m) => m.text).join("\n");
  const first = input.attendeeName.split(/\s+/)[0] || "there";
  const base = { model: "canned (no ANTHROPIC_API_KEY)", rule_id: null, rule_confidence: null };

  let t: Triage;
  if (SPAM.test(inbound)) {
    t = { ...base, category: "spam", priority: 3, summary: "Mass outreach, likely automated.", draft: "" };
  } else if (PITCH.test(inbound)) {
    t = {
      ...base,
      category: "decline",
      priority: 3,
      summary: "Unsolicited pitch for a product or service.",
      draft: `Hi ${first}, thanks for thinking of me. It's not a fit right now, so I'll pass, but good luck with it.`,
    };
  } else if (ASK.test(inbound)) {
    t = {
      ...base,
      category: "needs_reply",
      priority: 1,
      summary: "Personal ask that expects a real answer.",
      draft: `Hi ${first}, good to hear from you. Happy to help. Send me a couple of lines on the context and I'll take it from there.`,
    };
  } else {
    t = { ...base, category: "fyi", priority: 2, summary: "Update, no reply needed.", draft: "" };
  }

  // Light keyword match against rule triggers so the rule tag is visible in mock mode.
  // Confidence is kept below the auto threshold: canned output never auto-sends.
  const words = (s: string) => s.toLowerCase().match(/[a-z]{5,}/g)?.map((w) => w.replace(/(es|s)$/, "")) ?? [];
  const inboundLower = inbound.toLowerCase();
  const stop = new Set(["someone", "about", "would", "their", "there", "already"]);
  const rule = input.rules.find((r) => r.enabled && words(r.when_text).some((w) => !stop.has(w) && inboundLower.includes(w)));
  if (rule && t.category !== "spam") {
    t.rule_id = rule.id;
    t.rule_confidence = 0.5;
  }
  return t;
}
