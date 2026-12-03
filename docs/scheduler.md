# Scheduler (pg_cron)

The app has two scheduled routes, both protected by `Authorization: Bearer $CRON_SECRET`:

| Job | Route | Cadence | Does |
|---|---|---|---|
| `bm-dispatch` | `/api/cron/dispatch` | every minute | frees unpaid online holds and closes their checkout pages, queues 2-hour reminders, drains the outbox (texts, Barber alerts, refunds) with retries |
| `bm-daily` | `/api/cron/daily` | 11:00 and 12:00 UTC | Owners' 7:00 email (sent once a day; two runs cover summer and winter time), purges cancelled Shops, resends failed lead emails |

**The real cadence comes from pg_cron in Supabase** (migration `supabase/migrations/20261203090000_dispatch_schedule.sql`): every run calls the route over HTTP through `pg_net`. The crons in `vercel.json` stay as a once-a-day backstop, because Vercel Hobby allows nothing more frequent.

Booking does not wait for the scheduler: a hold whose 10 minutes ran out stops blocking its time at once (the engine ignores it and cancels it when someone books over it). The scheduler still matters for reminders, texts, alerts, refunds and closing checkout pages.

## Turn it on in production

The jobs do nothing until both Vault secrets exist, so the shared dev/test database stays quiet. In the production project's Supabase SQL editor (Dashboard → SQL Editor), run once:

```sql
select vault.create_secret('https://<your-app-domain>', 'app_base_url');  -- no trailing slash
select vault.create_secret('<the CRON_SECRET value from Vercel>', 'cron_secret');
```

Use the same `CRON_SECRET` the Vercel project has. To change one later:

```sql
select vault.update_secret(id, '<new value>') from vault.secrets where name = 'cron_secret';
```

## Check that it runs

```sql
-- The schedule
select jobid, jobname, schedule, active from cron.job;

-- Recent runs (did the SQL run?)
select jobid, status, return_message, start_time
from cron.job_run_details order by start_time desc limit 20;

-- Recent HTTP answers from the app (did the route succeed? 200 = ok, 401 = wrong secret)
select id, status_code, left(content, 200) as body, error_msg, created
from net._http_response order by created desc limit 20;
```

`net._http_response` keeps answers for about 6 hours.

## Pause or resume

```sql
-- Pause (remove the job)
select cron.unschedule('bm-dispatch');
select cron.unschedule('bm-daily');

-- Resume
select cron.schedule('bm-dispatch', '* * * * *', $$select private.run_dispatch()$$);
select cron.schedule('bm-daily', '0 11,12 * * *', $$select private.run_daily()$$);
```

Deleting either Vault secret also stops the calls without touching the schedule.
