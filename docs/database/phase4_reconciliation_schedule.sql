-- NOT APPLIED. Phase 4: run the Paystack payout check (Edge Function paystack-sync) every day at 06:30.
-- Apply AFTER phase4_reconciliation.sql and AFTER paystack-sync is deployed with its secrets.
--
-- Needs, set up by hand first (never saved in this repo):
--   * Edge Function secret PAYSTACK_SYNC_CRON_SECRET: a long random value.
--   * A Vault secret named 'paystack_sync_cron_secret' with the SAME value. In the SQL editor:
--       select vault.create_secret('<the same long random value>', 'paystack_sync_cron_secret');
--
-- The time is UTC, which is Ghana time. Paystack usually pays out on working days; a run on a day with no payout
-- just finds nothing new. Safe to re-run.

create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'paystack-sync';
select cron.schedule('paystack-sync', '30 6 * * *', $job$
  select net.http_post(
    url     := 'https://splpjwumqtfwsvdlgauo.supabase.co/functions/v1/paystack-sync',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'paystack_sync_cron_secret')),
    body    := '{"source":"schedule"}'::jsonb,
    timeout_milliseconds := 60000)
$job$);

select jobname, schedule, active from cron.job order by jobname;
