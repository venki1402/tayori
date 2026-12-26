-- Why a show could not be made, so the screen can say so.
-- The team summary and when it went to Slack (posted at most once).
alter table public.episodes
  add column fail_reason text,
  add column summary text,
  add column summary_posted_at timestamptz;

-- The rendered single-file version of a variant, once someone asked for it.
alter table public.episode_variants
  add column mp3_path text;

notify pgrst, 'reload schema';
