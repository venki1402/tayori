-- Code review of 27 Dec 2026, part 2 of 2. Apply only AFTER the code that
-- reads show content with the server's key is deployed: the code before it
-- read these tables as the member and would find nothing.
--
-- Give-to-get. A member locked out of a show could still read what was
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
