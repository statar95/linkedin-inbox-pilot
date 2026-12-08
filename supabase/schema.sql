-- linkedin-inbox-pilot schema. Run once in the Supabase SQL editor.
-- The app talks to these tables with the service role key from the server only.
-- Row level security is enabled with no policies, so the anon key can read nothing.

create table if not exists conversations (
  id                   text primary key,              -- Unipile chat_id
  attendee_name        text,
  attendee_headline    text,
  attendee_provider_id text,
  last_message_at      timestamptz,
  last_message_preview text,
  status               text not null default 'inbox'
                       check (status in ('inbox', 'archived', 'snoozed')),
  snooze_until         timestamptz,
  category             text check (category in ('needs_reply', 'fyi', 'spam', 'decline')),
  priority             int check (priority between 1 and 3),   -- 1 high, 3 low
  summary              text,
  triaged_at           timestamptz,
  created_at           timestamptz not null default now()
);

create table if not exists messages (
  id          text primary key,                       -- Unipile message_id
  chat_id     text not null references conversations(id) on delete cascade,
  is_me       boolean not null default false,
  sender_name text,
  text        text not null default '',
  sent_at     timestamptz not null,
  created_at  timestamptz not null default now()
);

create table if not exists rules (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  when_text  text not null,                           -- plain-English trigger
  do_text    text not null,                           -- plain-English action
  mode       text not null default 'review' check (mode in ('review', 'auto')),
  enabled    boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists drafts (
  id              uuid primary key default gen_random_uuid(),
  chat_id         text not null references conversations(id) on delete cascade,
  text            text not null,
  status          text not null default 'pending'
                  check (status in ('pending', 'sent', 'edited_sent', 'dismissed', 'auto_sent')),
  model           text,
  rule_id         uuid references rules(id) on delete set null,
  rule_confidence real,
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz
);

create table if not exists style_profile (
  id           int primary key default 1 check (id = 1),
  profile_text text not null,
  sample_count int not null default 0,
  updated_at   timestamptz not null default now()
);

-- Append-only audit log. Every send, auto-send and blocked auto-send lands here.
create table if not exists events (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null,
  chat_id    text,
  detail     jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_conversations_queue on conversations (status, priority, last_message_at desc);
create index if not exists idx_messages_chat on messages (chat_id, sent_at);
create index if not exists idx_drafts_chat_pending on drafts (chat_id) where status = 'pending';
create index if not exists idx_events_kind_time on events (kind, created_at desc);

alter table conversations enable row level security;
alter table messages      enable row level security;
alter table rules         enable row level security;
alter table drafts        enable row level security;
alter table style_profile enable row level security;
alter table events        enable row level security;

-- Example rules. Every rule starts in review mode: it tags drafts, it never sends.
insert into rules (name, when_text, do_text)
select * from (values
  ('Recruiter outreach',
   'A recruiter or agency pitches a role to me',
   'Thank them briefly and say I am not looking right now.'),
  ('Sales pitch',
   'Someone pitches a product, service or agency I did not ask about',
   'Decline politely in one sentence.'),
  ('Meeting request from a contact',
   'Someone I already know asks to meet or catch up',
   'Say yes and propose two times next week.')
) as seed(name, when_text, do_text)
where not exists (select 1 from rules);
