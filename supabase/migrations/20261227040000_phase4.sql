-- Give-to-get is a group setting. On unless the owner turns it off; team
-- groups are created with it off.
alter table public.groups
  add column give_to_get boolean not null default true;

-- The streak is fixed when a show is built, together with the numbers it
-- was worked out from, so it never changes when people join or leave later.
alter table public.episodes
  add column streak integer not null default 0,
  add column contributor_count integer not null default 0,
  add column member_count integer not null default 0;

notify pgrst, 'reload schema';
