-- NOT APPLIED. Schedules for guest emails. Apply only after phase4_guest_mail.sql, the send-receipt Edge Function and the
-- Vault secret guest_mail_hook_secret are all in place (see docs/receipts-setup.md). Safe to re-run.
--   pre-arrival-reminders : every day at 10:00 inn time (Africa/Accra is UTC all year), bookings arriving tomorrow.
--   guest-mail-retry      : every 10 minutes, pokes the mail function if an email is waiting or due another try.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.unschedule(jobid) from cron.job where jobname in ('pre-arrival-reminders', 'guest-mail-retry');
select cron.schedule('pre-arrival-reminders', '0 10 * * *', $$select public.queue_prearrival_reminders()$$);
select cron.schedule('guest-mail-retry', '*/10 * * * *', $$select public.guest_mail_retry_due()$$);
select jobname, schedule, command, active from cron.job order by jobname;
