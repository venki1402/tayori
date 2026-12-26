-- Tayori schema. Every table has row-level security on.
-- Rule: members can read their own groups' rows through the Data API.
-- All writes go through server routes that use the secret key (which bypasses
-- row-level security) after checking who is asking. So there are only
-- select policies here, and tables with no policy are server-only.

create schema if not exists private;

-- The 11 languages every Sarvam model in the pipeline covers (decision D4).
create domain public.lang_code as text
  check (value in ('hi-IN','bn-IN','ta-IN','te-IN','gu-IN','kn-IN','ml-IN',
                   'mr-IN','pa-IN','od-IN','en-IN'));

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  speak_lang public.lang_code not null,
  listen_lang public.lang_code not null,
  time_zone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  type text not null default 'family' check (type in ('family','friends','team')),
  cutoff_time time not null default '06:00',
  time_zone text not null default 'Asia/Kolkata',
  settings jsonb not null default '{}',
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Kept apart from groups so that members who can read a group cannot read
-- its webhook. No policy: server only.
create table public.group_secrets (
  group_id uuid primary key references public.groups (id) on delete cascade,
  slack_webhook_url text
);

create table public.memberships (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  missed_mention_paused boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  show_date date not null,
  audio_path text not null,
  clip_path text,
  duration_sec numeric(6,2),
  language public.lang_code,
  transcript text,
  words jsonb,
  gist_en text,
  safe_to_air boolean,
  category text,
  score smallint,
  clip_start numeric(6,2),
  clip_end numeric(6,2),
  reply_to_note_id uuid references public.notes (id) on delete set null,
  status text not null default 'uploaded'
    check (status in ('uploaded','transcribed','scored','failed','removed')),
  created_at timestamptz not null default now()
);
create index notes_group_date_idx on public.notes (group_id, show_date);
create index notes_user_idx on public.notes (user_id);

create table public.daily_prompts (
  group_id uuid not null references public.groups (id) on delete cascade,
  show_date date not null,
  question text not null,
  primary key (group_id, show_date)
);

-- One per group per day. The unique key is what makes the build idempotent.
create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  show_date date not null,
  status text not null default 'building'
    check (status in ('building','ready','failed','empty')),
  headline_note_id uuid references public.notes (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (group_id, show_date)
);

create table public.episode_variants (
  episode_id uuid not null references public.episodes (id) on delete cascade,
  language public.lang_code not null,
  manifest jsonb not null,
  duration_sec numeric(7,2),
  created_at timestamptz not null default now(),
  primary key (episode_id, language)
);

create table public.listens (
  episode_id uuid not null references public.episodes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (episode_id, user_id)
);

-- Generated speech, keyed by a hash of text + language + voice. Server only.
create table public.tts_cache (
  content_hash text primary key,
  language public.lang_code not null,
  voice text not null,
  audio_path text not null,
  characters integer not null,
  created_at timestamptz not null default now()
);

-- One row per live Sarvam call. Server only.
create table public.usage_log (
  id bigint generated always as identity primary key,
  api text not null check (api in ('stt','chat','prism','tts','translate')),
  model text not null,
  units numeric(12,2) not null,
  unit text not null,
  cost_inr numeric(10,4) not null,
  ref text not null,
  created_at timestamptz not null default now()
);
create index usage_log_created_idx on public.usage_log (created_at);

-- Membership check used by the policies. Security definer so that the
-- memberships policy can call it without recursing into itself; it lives in
-- a schema the Data API does not expose.
create function private.is_member(target_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.group_id = target_group and m.user_id = (select auth.uid())
  );
$$;

create function private.shares_group(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships mine
    join public.memberships theirs on theirs.group_id = mine.group_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other_user
  );
$$;

revoke all on function private.is_member(uuid) from public;
revoke all on function private.shares_group(uuid) from public;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.shares_group(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_secrets enable row level security;
alter table public.memberships enable row level security;
alter table public.notes enable row level security;
alter table public.daily_prompts enable row level security;
alter table public.episodes enable row level security;
alter table public.episode_variants enable row level security;
alter table public.listens enable row level security;
alter table public.tts_cache enable row level security;
alter table public.usage_log enable row level security;

-- Privileges are stated explicitly so nothing depends on project defaults.
-- Signed-in members may only read; nothing is granted to anon. The server's
-- secret key runs as service_role, which bypasses row-level security but
-- still needs table privileges.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant select on public.profiles, public.groups, public.memberships,
  public.notes, public.daily_prompts, public.episodes,
  public.episode_variants, public.listens to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

create policy "read own profile and group-mates" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.shares_group(id)));

create policy "read own groups" on public.groups
  for select to authenticated using ((select private.is_member(id)));

create policy "read memberships of own groups" on public.memberships
  for select to authenticated using ((select private.is_member(group_id)));

create policy "read notes of own groups" on public.notes
  for select to authenticated
  using (status <> 'removed' and (select private.is_member(group_id)));

create policy "read prompts of own groups" on public.daily_prompts
  for select to authenticated using ((select private.is_member(group_id)));

create policy "read episodes of own groups" on public.episodes
  for select to authenticated using ((select private.is_member(group_id)));

create policy "read variants of own groups" on public.episode_variants
  for select to authenticated
  using (exists (
    select 1 from public.episodes e
    where e.id = episode_id and (select private.is_member(e.group_id))
  ));

create policy "read listens of own groups" on public.listens
  for select to authenticated
  using (exists (
    select 1 from public.episodes e
    where e.id = episode_id and (select private.is_member(e.group_id))
  ));

-- Private bucket for recordings, clips and generated speech. No storage
-- policies: the server hands out short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit)
values ('audio', 'audio', false, 2097152)
on conflict (id) do nothing;

notify pgrst, 'reload schema';
