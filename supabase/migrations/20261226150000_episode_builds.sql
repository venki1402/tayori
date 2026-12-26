-- Rebuilds are capped per show, and a build that died mid-way must be
-- detectable, so the episode records how often and when it was last built.
alter table public.episodes
  add column build_count integer not null default 0,
  add column updated_at timestamptz not null default now();

notify pgrst, 'reload schema';
