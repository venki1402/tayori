-- Question of the day, translated once per language and shared by every
-- group. Server only: no policy.
create table public.prompt_translations (
  question text not null,
  language public.lang_code not null,
  text text not null,
  created_at timestamptz not null default now(),
  primary key (question, language)
);
alter table public.prompt_translations enable row level security;
revoke all on public.prompt_translations from anon, authenticated;
grant all on public.prompt_translations to service_role;

-- A note Prism kept out of the show is visible only to the person who sent
-- it. Group-mates cannot read it, even by asking the database directly.
drop policy "read notes of own groups" on public.notes;
create policy "read notes of own groups" on public.notes
  for select to authenticated
  using (
    status <> 'removed'
    and (select private.is_member(group_id))
    and (safe_to_air is distinct from false or user_id = (select auth.uid()))
  );

notify pgrst, 'reload schema';
