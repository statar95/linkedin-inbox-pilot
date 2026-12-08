// The trust ladder. Rules are plain-English When/Do cards. Every rule starts in review
// mode, where a match only tags the draft. A rule can send on its own only when ALL of:
//   - the rule is switched to auto mode by a human,
//   - Claude's confidence that the rule applies is >= AUTO_CONFIDENCE_THRESHOLD,
//   - fewer than MAX_AUTO_SENDS_PER_DAY auto-sends went out in the last 24h (default 0 = never),
//   - the last app-initiated send was at least MIN_SECONDS_BETWEEN_AUTO_SENDS ago.
// Every outcome, including a blocked auto-send, is written to the events log.

import { AUTO_CONFIDENCE_THRESHOLD, config } from "./config";
import type { Store } from "./store";
import type { Rule } from "./types";

export const SEED_RULES: Pick<Rule, "name" | "when_text" | "do_text">[] = [
  {
    name: "Recruiter outreach",
    when_text: "A recruiter or agency pitches a role to me",
    do_text: "Thank them briefly and say I am not looking right now.",
  },
  {
    name: "Sales pitch",
    when_text: "Someone pitches a product, service or agency I did not ask about",
    do_text: "Decline politely in one sentence.",
  },
  {
    name: "Meeting request from a contact",
    when_text: "Someone I already know asks to meet or catch up",
    do_text: "Say yes and propose two times next week.",
  },
];

export type AutoSendDecision = { allowed: true } | { allowed: false; reason: string };

export async function canAutoSend(store: Store, rule: Rule | undefined, confidence: number | null): Promise<AutoSendDecision> {
  if (!rule) return { allowed: false, reason: "no rule matched" };
  if (!rule.enabled) return { allowed: false, reason: "rule disabled" };
  if (rule.mode !== "auto") return { allowed: false, reason: "rule is in review mode" };
  if ((confidence ?? 0) < AUTO_CONFIDENCE_THRESHOLD) {
    return { allowed: false, reason: `confidence ${confidence ?? 0} below ${AUTO_CONFIDENCE_THRESHOLD}` };
  }
  if (config.maxAutoSendsPerDay <= 0) return { allowed: false, reason: "MAX_AUTO_SENDS_PER_DAY is 0" };

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const sentToday = await store.countEventsSince("auto_sent", since);
  if (sentToday >= config.maxAutoSendsPerDay) {
    return { allowed: false, reason: `daily cap reached (${sentToday}/${config.maxAutoSendsPerDay})` };
  }

  const last = await store.lastEventAt(["auto_sent"]);
  if (last && Date.now() - Date.parse(last) < config.minSecondsBetweenAutoSends * 1000) {
    return { allowed: false, reason: "too soon after the previous auto-send" };
  }
  return { allowed: true };
}
