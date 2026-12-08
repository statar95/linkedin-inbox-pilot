// Every environment variable the app reads, in one place.

/** The Claude model used for triage, drafting and the style profile. Override with ANTHROPIC_MODEL. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

const isProd = process.env.NODE_ENV === "production";

export const config = {
  model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",

  supabaseUrl: process.env.SUPABASE_URL || "",
  supabaseKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",

  unipileDsn: process.env.UNIPILE_DSN || "",
  unipileKey: process.env.UNIPILE_API_KEY || "",
  unipileAccountId: process.env.UNIPILE_ACCOUNT_ID || "",

  // Outside production an unset secret falls back to a fixed local value so `npm run mock`
  // works with zero setup. In production an unset secret rejects every webhook call.
  webhookSecret: process.env.WEBHOOK_SECRET || (isProd ? "" : "local-dev-secret"),

  appPassword: process.env.APP_PASSWORD || "",

  /** Who the drafts are written as. Used in prompts only. */
  ownerName: process.env.OWNER_NAME || "the account owner",
  ownerContext: process.env.OWNER_CONTEXT || "",

  /** Auto-sends allowed per rolling 24h. 0 (the default) means rules can never send on their own. */
  maxAutoSendsPerDay: Math.max(0, Number(process.env.MAX_AUTO_SENDS_PER_DAY || 0) || 0),
  /** Minimum gap between any two outbound sends made by the app on its own. */
  minSecondsBetweenAutoSends: Math.max(0, Number(process.env.MIN_SECONDS_BETWEEN_AUTO_SENDS || 120) || 0),

  isProd,
};

export const AUTO_CONFIDENCE_THRESHOLD = 0.8;

export const hasClaude = () => Boolean(config.anthropicKey);
export const hasSupabase = () => Boolean(config.supabaseUrl && config.supabaseKey);
export const hasUnipile = () => Boolean(config.unipileDsn && config.unipileKey);
