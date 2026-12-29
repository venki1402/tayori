-- Two-way Slack, step 2: a voice clip posted in a connected channel becomes
-- a note. Three tables, all server only: row-level security is on and there
-- is no policy, so no browser can read or write them.

-- Every event Slack delivers has an id, and Slack delivers again when it
-- does not get an answer in time. The primary key is what makes a repeat
-- do nothing.
create table public.slack_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);
alter table public.slack_events enable row level security;

-- One row per Slack file, written BEFORE the file is transcribed. The note
-- pipeline starts paying as soon as it runs, so the claim has to come first:
-- the same clip arriving under two event ids is still one note.
create table public.slack_files (
  file_id text primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  note_id uuid references public.notes (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.slack_files enable row level security;

-- Which Tayori member a Slack user is. The member is an account nobody can
-- sign in to, made on the person's first clip.
create table public.slack_users (
  team_id text not null,
  slack_user_id text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, slack_user_id)
);
alter table public.slack_users enable row level security;

notify pgrst, 'reload schema';
