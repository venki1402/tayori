-- The scheduler. Every 5 minutes Postgres asks the app to build the shows
-- whose cut-off has passed. The app's address and the shared secret are
-- read from Supabase Vault at run time, so neither is in this file:
--
--   select vault.create_secret('https://your-app.example', 'app_url');
--   select vault.create_secret('<the CRON_SECRET value>', 'cron_secret');
--
-- Until both exist the job runs and does nothing.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function private.call_build_due()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text;
  secret text;
begin
  select decrypted_secret into app_url from vault.decrypted_secrets where name = 'app_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if app_url is null or secret is null then
    return;
  end if;
  -- pg_net sends this in the background; the app answers at once and does
  -- the building after it has answered.
  perform net.http_post(
    url := app_url || '/api/cron/build-due',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function private.call_build_due() from public, anon, authenticated;

select cron.schedule('tayori-build-due', '*/5 * * * *', 'select private.call_build_due()');

-- cron.job_run_details is never cleaned up on its own.
select cron.schedule(
  'tayori-trim-cron-log',
  '15 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$
);
