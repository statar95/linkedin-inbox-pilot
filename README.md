# linkedin-inbox-pilot

A Superhuman-style, keyboard-driven inbox for LinkedIn DMs. New messages arrive by webhook, Claude triages each conversation and drafts a reply in your voice, and you clear the pile with `j`, `k`, `Enter` and `⌘Enter`.

A clean, standalone copy of tooling I built for my own work, broken out so anyone can use it.

![Inbox Pilot in mock mode: triaged DMs on the left, the conversation and Claude's draft on the right](docs/screenshot.png)

> **Nothing is sent without a human by default.** Read the [safety](#safety) section before connecting a real account.

## How it works

```
LinkedIn ──> Unipile ──webhook──> /api/webhooks/unipile ──> Claude: triage + draft ──> Supabase
                                                                                          │
  Unipile <── /api/action <── you press ⌘Enter <── keyboard queue UI <───────────────────┘
```

- **Unipile** holds the LinkedIn session and posts each new message to the webhook.
- **Claude** sorts every conversation as `needs_reply`, `fyi`, `spam` or `decline`, sets a priority, writes a one-line summary and drafts a reply. A `/api/sync` backfill learns a short style profile from your own sent messages, so drafts sound like you.
- **Supabase** stores conversations, messages, drafts, rules and an audit log of events.
- **The queue** is a single page you drive from the keyboard. Sending and archiving are separate steps, so a reply you just sent stays on screen until you archive it.

## Quick start: mock mode (2 minutes, no accounts)

```bash
npm install
npm run dev          # terminal 1
npm run mock         # terminal 2: fires 3 fake DMs through the full pipeline
```

Open http://localhost:3000 and press `?`.

The three DMs are a cold sales pitch, a piece of spam, and a friend asking for an intro. With nothing configured, the app:

- stores data in a local JSON file (`.data/inbox.json`) instead of Supabase,
- uses canned keyword triage and template drafts instead of Claude,
- simulates sends instead of calling Unipile.

A "mock mode" badge in the header shows which of these is in effect. Add `ANTHROPIC_API_KEY` to `.env.local` to get real Claude triage and drafts on the same mock DMs. To start again, `rm -rf .data`.

## Real setup

1. **Env.** `cp .env.example .env.local`. Every variable is documented there.
2. **Supabase.** Create a project, run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor, and set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Settings → API). The key is used server-side only. Row level security is on with no policies, so the anon key can read nothing.
3. **Anthropic.** Set `ANTHROPIC_API_KEY`. The model is the `DEFAULT_MODEL` constant in [`src/lib/config.ts`](src/lib/config.ts); override it with `ANTHROPIC_MODEL`. Optionally set `OWNER_NAME` and `OWNER_CONTEXT` so drafts know who they speak for.
4. **Access.** Set `APP_PASSWORD` (a single-password cookie gate) and a long random `WEBHOOK_SECRET`. In production the app refuses to serve without `APP_PASSWORD`, and rejects every webhook call without `WEBHOOK_SECRET`.
5. **Deploy.** Any Next.js host works (for example Vercel). Set the same env vars there.
6. **Unipile.** Connect your LinkedIn account in the Unipile dashboard, then set `UNIPILE_DSN` (host:port), `UNIPILE_API_KEY` and `UNIPILE_ACCOUNT_ID`.
7. **Webhook.** In Unipile, add a new-message webhook pointing at
   `https://YOUR-APP/api/webhooks/unipile?secret=YOUR_WEBHOOK_SECRET`
8. **Backfill and style profile.** Call once:
   `https://YOUR-APP/api/sync?secret=YOUR_WEBHOOK_SECRET&chats=25`
   This stores your 25 most recent conversations, builds the style profile from your own sent messages, then triages and drafts every conversation that is waiting on you.

Unipile payload shapes vary slightly between webhook bodies and API responses. Everything that touches Unipile is in [`src/lib/unipile.ts`](src/lib/unipile.ts), and `normalizeMessage()` accepts both shapes. Check it against the [Unipile docs](https://developer.unipile.com) when you connect.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `j` / `k` | Next / previous conversation |
| `Enter` | Edit the draft |
| `⌘Enter` (`Ctrl+Enter`) | Send. Works while editing too |
| `Esc` | Stop editing / close the overlay |
| `e` | Archive |
| `x` | Dismiss the draft |
| `Shift+H` | Snooze 24 hours |
| `?` | Shortcut overlay |

Sending does not archive. The sent reply is added to the transcript so you can see what went out, and `e` takes the conversation off the pile. Snoozed conversations come back on their own when the snooze runs out, and any new inbound message brings an archived or snoozed thread back to the inbox.

## Rules (the trust ladder)

`/rules` holds plain-English cards: **When** (a trigger) and **Do** (what the reply should do). Claude checks every inbound conversation against them and tags the draft with the one rule that clearly applies.

- Every rule starts in **review** mode: a match only shapes and tags the draft. You still press send.
- You can promote a rule to **auto**. It then sends on its own only if all of these hold:
  - Claude's confidence that the rule applies is at least 0.8,
  - the rolling 24-hour count of auto-sends is under `MAX_AUTO_SENDS_PER_DAY` (**default 0, which turns auto-sending off entirely**),
  - at least `MIN_SECONDS_BETWEEN_AUTO_SENDS` (default 120) have passed since the last auto-send.
- Every outcome is written to the events log and shown on `/activity`: sends, auto-sends, and auto-sends that were blocked, with the reason.

The schema seeds three example rules, all in review mode. The logic is in [`src/lib/rules.ts`](src/lib/rules.ts).

## Safety

- **Nothing is sent without a human by default.** Replies go out when you press `⌘Enter`. Auto-sending needs a rule you promoted yourself *and* a non-zero `MAX_AUTO_SENDS_PER_DAY`, and is capped, spaced out and logged.
- **Reads come by webhook, not polling.** The app never scrapes or polls LinkedIn on a timer. The only bulk read is the one-off `/api/sync` backfill you trigger by hand.
- **Sends go at human pace.** Manual sends happen one keypress at a time. Auto-sends are capped per day and spaced apart.
- **Your data stays in your own Supabase.** Message bodies are stored in your project and sent to Anthropic only to triage and draft. There is no third-party analytics.
- **Use at your own risk.** Automating LinkedIn activity, including through third-party APIs such as Unipile, may breach LinkedIn's User Agreement and can get an account restricted. You are responsible for how you use this.

## Project layout

```
src/
  app/
    page.tsx                    queue (server-rendered, then keyboard-driven)
    rules/, activity/, login/   rule cards, audit log, password gate
    api/webhooks/unipile/       inbound messages
    api/sync/                   one-off backfill + style profile
    api/action/                 send / archive / dismiss / snooze
    api/queue/, api/rules/, api/login/
  components/Queue.tsx          the keyboard UI
  lib/
    pipeline.ts                 ingest -> triage -> draft -> (maybe) auto-send
    claude.ts                   prompts, tool schema, canned fallback
    rules.ts                    trust-ladder gates
    unipile.ts                  the only file that talks to Unipile
    store/                      Supabase and local-file implementations of one interface
  proxy.ts                      APP_PASSWORD cookie gate
scripts/mock.mjs                3 fake DMs
supabase/schema.sql
```

## Known limitations

- Single user, single LinkedIn account.
- The webhook triages inline, so a slow model call makes the webhook response slow. Fine at personal volume.
- The canned (no API key) triage is keyword matching, there only so mock mode works. It never auto-sends.
- No automated tests yet. `npm run typecheck`, `npm run build` and `npm run mock` are the checks.
