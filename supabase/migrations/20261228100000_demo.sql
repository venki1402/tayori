-- Demo groups. A template group is seeded once by scripts/seed-demo.ts and
-- nobody visits it. "Hear a demo" gives each visitor a private copy of one:
-- new rows that point at the same audio files, so a copy costs nothing.

alter table public.groups
  -- Set on a template: 'family', 'friends' or 'team'. A mock run of the seed
  -- script uses 'mock-family' and so on, which the live site never offers.
  add column demo_key text unique
    check (demo_key ~ '^(mock-)?(family|friends|team)$'),
  -- Set on a visitor's copy: the template it was made from. Deleting the
  -- template deletes its copies.
  add column demo_source uuid references public.groups (id) on delete cascade;

-- One copy of a template per visitor, even if they tap twice.
create unique index groups_demo_copy_idx
  on public.groups (demo_source, created_by)
  where demo_source is not null;

-- A copied note or show remembers its original. Only originals own audio
-- files, clip text is translated once for every copy, and a show a visitor
-- made themselves (no original) is what the demo limits count.
alter table public.notes
  add column copied_from uuid references public.notes (id) on delete cascade;
alter table public.episodes
  add column copied_from uuid references public.episodes (id) on delete cascade;

create index notes_copied_from_idx on public.notes (copied_from) where copied_from is not null;
create index episodes_copied_from_idx on public.episodes (copied_from) where copied_from is not null;

notify pgrst, 'reload schema';
