-- Earlier shows. A member can go back through a group's shows, but not
-- further than the one show that was the latest when they joined: what
-- people said to a smaller group stays with that group.
--
-- "Built" is episodes.created_at, the first time the show was made. A
-- remake does not move it.
create function private.can_see_show(target_group uuid, built timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.group_id = target_group
      and m.user_id = (select auth.uid())
      and (
        built >= m.joined_at
        -- One show of grace: the newest finished show from before they
        -- joined, so a newcomer has something to hear on day one.
        or built = (
          select max(e.created_at) from public.episodes e
          where e.group_id = target_group
            and e.status = 'ready'
            and e.created_at < m.joined_at
        )
      )
  );
$$;

revoke all on function private.can_see_show(uuid, timestamptz) from public;
grant execute on function private.can_see_show(uuid, timestamptz) to authenticated;

drop policy "read episodes of own groups" on public.episodes;
create policy "read episodes since joining" on public.episodes
  for select to authenticated
  using (private.can_see_show(group_id, created_at));

-- Variants and listens follow their episode.
drop policy "read variants of own groups" on public.episode_variants;
create policy "read variants of visible episodes" on public.episode_variants
  for select to authenticated
  using (exists (
    select 1 from public.episodes e
    where e.id = episode_id and private.can_see_show(e.group_id, e.created_at)
  ));

drop policy "read listens of own groups" on public.listens;
create policy "read listens of visible episodes" on public.listens
  for select to authenticated
  using (exists (
    select 1 from public.episodes e
    where e.id = episode_id and private.can_see_show(e.group_id, e.created_at)
  ));

-- The show list is read newest first for one group.
create index episodes_group_created_idx on public.episodes (group_id, created_at desc);

notify pgrst, 'reload schema';
