create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.unschedule(jobid) from cron.job where jobname in ('night-audit','release-unpaid-holds');
select cron.schedule('night-audit', '0 3 * * *', $$select public.run_night_audit()$$);
select cron.schedule('release-unpaid-holds', '*/15 * * * *', $$select public.release_unpaid_holds()$$);
select jobname, schedule, command, active from cron.job order by jobname;
