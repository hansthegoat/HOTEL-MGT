-- PART B of phase3_lockdown.sql. Apply ONLY after the new app build is live in production.
begin;
-- PART B - SPLIT POINT. Everything below breaks OLD app builds. Apply only after the new build is live.
-- ====================================================================================================

-- 14. Drop the write policies that let the browser change money, bookings, issues and tasks ----------------
-- (create_reservation already creates the guest, the booking and its folio; run_night_audit posts
--  charges; hk_* and mi_* own tasks and issues; set_unit_block / record_unit_keys /
--  set_unit_details own units.)
drop policy if exists "Front office adds charges"                   on public.charges;
drop policy if exists "Front office opens folios"                   on public.folios;
drop policy if exists "Front office creates bookings"              on public.reservations;
drop policy if exists "Staff can insert guests"                    on public.guests;
drop policy if exists "Managers create tasks"                      on public.housekeeping_tasks;
drop policy if exists "Housekeeping and managers update tasks"     on public.housekeeping_tasks;
drop policy if exists "staff report issues"                        on public.maintenance_issues;
drop policy if exists "staff update issues"                        on public.maintenance_issues;
drop policy if exists "Managers update units"                      on public.units;
-- KEPT on purpose: "Front office updates guests" (contact details; no money; audited by trigger),
-- "Managers add units" (new rooms; audited), "Owner updates property" (owner settings; audited),
-- and both night_audits policies (night audit is being rebuilt elsewhere).

-- 15. Table privileges: defence in depth behind row-level security -----------------------------------------------
-- Nobody signed out ("anon") needs any table. Signed-in staff keep SELECT everywhere, plus only the
-- few writes that still have a policy. DELETE and TRUNCATE go everywhere: nothing is ever deleted.
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p') loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke delete, truncate, references, trigger on public.%I from authenticated', t);
    begin
      execute format('revoke maintain on public.%I from authenticated', t);
    exception when others then null;   -- MAINTAIN exists only on PostgreSQL 17+
    end;
  end loop;
end $$;

-- Writes with no remaining policy: remove the privilege too.
revoke insert, update on public.charges             from authenticated;
revoke insert, update on public.folios              from authenticated;
revoke insert, update on public.payments            from authenticated;
revoke insert, update on public.reservations        from authenticated;
revoke insert, update on public.housekeeping_tasks  from authenticated;
revoke insert, update on public.maintenance_issues  from authenticated;
revoke insert, update on public.staff               from authenticated;
revoke insert, update on public.audit_log           from authenticated;
revoke insert, update on public.reservation_events  from authenticated;
revoke insert         on public.guests              from authenticated;
revoke        update  on public.units               from authenticated;
commit;
