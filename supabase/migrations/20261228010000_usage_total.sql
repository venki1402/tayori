-- Code review of 27 Dec 2026, part 1 of 2. Safe to apply before the code
-- that uses it is deployed: it only adds a function.
--
-- The daily cap is summed in the database. Summing rows in the app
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

notify pgrst, 'reload schema';
