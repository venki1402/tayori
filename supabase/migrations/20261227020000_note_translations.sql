-- What was said in a clip, in a listener's language. Filled on demand the
-- first time someone taps "Read" in that language, then reused.
create table public.note_translations (
  note_id uuid not null references public.notes (id) on delete cascade,
  language public.lang_code not null,
  text text not null,
  created_at timestamptz not null default now(),
  primary key (note_id, language)
);

alter table public.note_translations enable row level security;
revoke all on public.note_translations from anon, authenticated;
grant select on public.note_translations to authenticated;
grant all on public.note_translations to service_role;

create policy "read translations of own groups" on public.note_translations
  for select to authenticated
  using (exists (
    select 1 from public.notes n
    where n.id = note_id and (select private.is_member(n.group_id))
  ));

notify pgrst, 'reload schema';
