-- Fixes from the code review of 27 Dec 2026.

-- 1. The daily cap is summed in the database. Summing rows in the app
-- stopped counting at the Data API's row limit (1,000 rows a day).
create function public.usage_spent_since(since timestamptz)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(cost_inr), 0) from public.usage_log where created_at >= since;
$$;

revoke all on function public.usage_spent_since(timestamptz) from public, anon, authenticated;
grant execute on function public.usage_spent_since(timestamptz) to service_role;

-- 2. Give-to-get. A member locked out of a show could still read what was
-- said in it straight from the Data API, because these tables were readable
-- by any member. The content now reaches a browser only through server
-- routes, which apply the lock first. Members keep the columns the group
-- screen needs: who sent a note, and the state of each show.
revoke select on public.episode_variants, public.note_translations from authenticated;

revoke select on public.notes from authenticated;
grant select (id, group_id, user_id, show_date, safe_to_air, reply_to_note_id, status, created_at)
  on public.notes to authenticated;

revoke select on public.episodes from authenticated;
grant select (id, group_id, show_date, status, created_at, updated_at, build_count,
              streak, contributor_count, member_count, fail_reason)
  on public.episodes to authenticated;

notify pgrst, 'reload schema';
