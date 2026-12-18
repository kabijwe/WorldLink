-- WorldLink Communications Ltd. | Region 7 | NBU-6
-- Schedules the daily FA report card email (supabase/functions/fa-daily-report) at 08:00 Nepal time.
-- Run once in the Supabase SQL Editor after deploying the function. Replace PUT-YOUR-CRON-SECRET-HERE.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('fa-daily-report') where exists (select 1 from cron.job where jobname = 'fa-daily-report');
select cron.schedule('fa-daily-report', '15 2 * * *', $$
  select net.http_post(
    url := 'https://fzdjlqbepokbnubfjyni.supabase.co/functions/v1/fa-daily-report',
    headers := '{"Content-Type":"application/json","x-cron-secret":"PUT-YOUR-CRON-SECRET-HERE"}'::jsonb,
    body := '{}'::jsonb
  );
$$);

-- Send once now to test:
-- select net.http_post(url := 'https://fzdjlqbepokbnubfjyni.supabase.co/functions/v1/fa-daily-report', headers := '{"Content-Type":"application/json","x-cron-secret":"PUT-YOUR-CRON-SECRET-HERE"}'::jsonb, body := '{}'::jsonb);
