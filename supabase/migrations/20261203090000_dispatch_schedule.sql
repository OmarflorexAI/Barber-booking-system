-- Run the app's scheduled jobs from the database, so they keep their real cadence on
-- Vercel Hobby (whose own crons may run at most once a day and stay as a backstop).
--
--   bm-dispatch  every minute     GET /api/cron/dispatch  (free unpaid holds, queue reminders, drain the outbox)
--   bm-daily     11:00 and 12:00 UTC  GET /api/cron/daily  (Owners' 7:00 email in summer and winter, purges, leads)
--
-- The jobs read two Vault secrets by name: `app_base_url` (e.g. https://example.vercel.app,
-- no trailing slash) and `cron_secret` (the app's CRON_SECRET). With either one missing they
-- do nothing, so a database without them (the shared dev/test project) stays quiet.
-- Setup, checking runs and pausing: docs/scheduler.md. No secrets live in this file.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create schema if not exists private;

-- Call one of the app's cron routes with the shared secret. Fire and forget: pg_net sends
-- the request after the transaction commits and records the answer in net._http_response.
create or replace function private.call_cron_route(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_base text;
  v_secret text;
begin
  select decrypted_secret into v_base from vault.decrypted_secrets where name = 'app_base_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  if coalesce(v_base, '') = '' or coalesce(v_secret, '') = '' then
    return; -- not set up on this database
  end if;

  perform net.http_get(
    url := rtrim(v_base, '/') || p_path,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 55000
  );
end;
$$;

create or replace function private.run_dispatch() returns void
language sql security definer set search_path = '' as $$
  select private.call_cron_route('/api/cron/dispatch');
$$;

create or replace function private.run_daily() returns void
language sql security definer set search_path = '' as $$
  select private.call_cron_route('/api/cron/daily');
$$;

-- Only the scheduler (running as the owner) may call these: they read Vault secrets.
revoke all on function private.call_cron_route(text) from public, anon, authenticated;
revoke all on function private.run_dispatch() from public, anon, authenticated;
revoke all on function private.run_daily() from public, anon, authenticated;

-- Schedule idempotently: drop any earlier job of the same name first.
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('bm-dispatch', 'bm-daily');
  perform cron.schedule('bm-dispatch', '* * * * *', $job$select private.run_dispatch()$job$);
  perform cron.schedule('bm-daily', '0 11,12 * * *', $job$select private.run_daily()$job$);
end;
$$;
