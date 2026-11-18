-- NOT APPLIED. Phase 3: a real night audit. The owner approves before this runs.
-- Requires security_hardening.sql, phase1_roles_and_audit.sql and phase2_bookings.sql. One transaction. Safe to re-run.
--
-- WHAT WAS WRONG (read from the live database, 2026-11-17)
--   * Live run_night_audit(p_property_id uuid) matches security_hardening.sql, NOT phase2_bookings.sql
--     (phase2 only describes it in comments; it never defines it).
--   * A unit with no rate was charged GH₵ 500 (coalesce(rate,500)). Wrong money, silently.
--   * "Already charged today" was judged by created_at::date, which is the UTC date, not the Accra date.
--   * It never closed the day. The browser wrote status = 'closed' itself (RLS let managers insert and update
--     night_audits), so a day could be marked closed with no charges posted.
--   * Nothing schedules it (pg_cron is not installed), so "Auto-runs at 03:00" was false.
--
-- WHAT THIS DOES
--   run_night_audit(p_business_date date default null) -> jsonb, SECURITY DEFINER.
--   Who may call it: an owner or manager (aal2), or the scheduler (postgres / service role with no staff login).
--   Business date: Africa/Accra (the property timezone). The business day rolls over at 06:00, so the 03:00 run
--   closes the night that has just ended (yesterday's date) and a manager pressing Run at 22:00 closes today.
--   Steps, all in one transaction, results stored on the night_audits row:
--     1. Room charge for every checked-in stay that has begun (check_in <= date): one night, one charge, at most
--        one per folio per business date (unique index). Running twice posts nothing new.
--     2. A unit with no rate gets NO charge and an exception "Room 103 has no rate". No invented price.
--     3. Flags (no automatic changes): confirmed bookings whose arrival date has passed (no-show candidates);
--        guests still checked in on or after their checkout date; departed guests who still owe money.
--     4. Marks the day closed with who, when and totals (rooms charged, amount, exceptions).
--   Re-running a closed date returns the stored result and posts nothing (already_closed = true).
--   Closing happens ONLY here. The browser can read night_audits but never insert or update it.
--   Reopening a closed day is deliberately not built in this pass (owner decision).
--   Dropped: the old one-argument run_night_audit(uuid) (it invented the 500 rate).
--
-- Errors meant for people use SQLSTATE P0001 (see src/lib/errors.ts).

begin;

-- 1. Columns --------------------------------------------------------------------------------
alter table public.night_audits
  add column if not exists started_at       timestamptz,
  add column if not exists closed_by_name   text,
  add column if not exists rooms_charged    integer,
  add column if not exists amount_charged   numeric,
  add column if not exists exceptions_count integer,
  add column if not exists results          jsonb not null default '{}'::jsonb,
  add column if not exists run_by_scheduler boolean not null default false;

alter table public.charges
  add column if not exists business_date date;

-- Old room charges (posted by the previous audit) get the business date they were posted for, using the
-- same rule as the function (Accra time, day rolls over at 06:00), so a re-run never charges that night again.
update public.charges
   set business_date = ((created_at at time zone 'Africa/Accra') - interval '6 hours')::date
 where business_date is null and description like 'Room charge - %';

-- At most one room charge per folio per business date.
create unique index if not exists charges_room_night_key
  on public.charges (folio_id, business_date)
  where business_date is not null and description like 'Room charge - %';

-- 2. Closing only through the function ----------------------------------------------------------
drop policy if exists "Managers create audits" on public.night_audits;
drop policy if exists "Managers update audits" on public.night_audits;
drop policy if exists "Staff can view audits"  on public.night_audits;
drop policy if exists "Owner, manager and finance view audits" on public.night_audits;
revoke all on public.night_audits from anon, authenticated;
grant select on public.night_audits to authenticated;
create policy "Owner, manager and finance view audits" on public.night_audits
  for select to authenticated
  using (public.has_staff_role(array['owner','manager','finance']::public.staff_role[]));
-- No insert / update / delete policy: only run_night_audit() writes (it is SECURITY DEFINER).

-- 3. The function --------------------------------------------------------------------------------
drop function if exists public.run_night_audit(uuid);

create or replace function public.run_night_audit(p_business_date date default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := auth.uid();
  v_actor     text;
  v_scheduler boolean := false;
  v_property  uuid;
  v_tz        text;
  v_date      date;
  v_audit     public.night_audits%rowtype;
  v_res       record;
  v_ex        jsonb := '[]'::jsonb;
  v_rooms     integer := 0;
  v_amount    numeric := 0;
  v_skipped   integer := 0;
  v_noshow    integer := 0;
  v_over      integer := 0;
  v_owing     integer := 0;
  v_rows      integer;
  v_result    jsonb;
begin
  -- Who is calling: a signed-in owner/manager (aal2), or the scheduler with no staff login.
  if v_uid is not null then
    if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
      raise exception 'Only owners and managers can run the night audit' using errcode = '42501';
    end if;
    select full_name into v_actor from public.staff where id = v_uid;
  elsif coalesce(auth.role(), '') = 'service_role' or session_user in ('postgres', 'supabase_admin') then
    v_scheduler := true;
    v_actor := 'Automatic night audit';
  else
    raise exception 'Only owners and managers can run the night audit' using errcode = '42501';
  end if;

  select p.id, p.timezone into v_property, v_tz from public.properties p order by p.created_at limit 1;
  if v_property is null then
    raise exception 'No property is set up' using errcode = 'P0001';
  end if;
  v_tz := coalesce(v_tz, 'Africa/Accra');

  -- Business day rolls over at 06:00 local time
  v_date := coalesce(p_business_date, ((now() at time zone v_tz) - interval '6 hours')::date);
  if v_date > ((now() at time zone v_tz))::date then
    raise exception 'The night audit cannot be run for a future date' using errcode = 'P0001';
  end if;

  -- One row per business date; lock it so two people pressing Run cannot both post
  insert into public.night_audits (property_id, business_date, status)
    values (v_property, v_date, 'scheduled')
    on conflict (property_id, business_date) do nothing;
  select * into v_audit from public.night_audits
    where property_id = v_property and business_date = v_date for update;

  -- A day the OLD version marked closed has no stored results: run it properly now. Charges already posted
  -- for that night are skipped by the unique key above, so nobody is charged twice.
  if v_audit.status = 'closed' and v_audit.results <> '{}'::jsonb then
    return coalesce(v_audit.results, '{}'::jsonb)
      || jsonb_build_object('already_closed', true, 'business_date', v_date,
                            'closed_at', v_audit.closed_at, 'closed_by_name', v_audit.closed_by_name);
  end if;

  update public.night_audits set status = 'running', started_at = now() where id = v_audit.id;

  -- Step 1 and 2: room charges, one night per checked-in stay
  for v_res in
    select r.id as reservation_id, r.check_in, r.check_out, f.id as folio_id,
           u.id as unit_id, u.name as unit_name, u.rate, g.full_name as guest_name
      from public.reservations r
      join public.units u on u.id = r.unit_id
      join public.guests g on g.id = r.guest_id
      left join public.folios f on f.reservation_id = r.id
     where r.property_id = v_property and r.status = 'checked_in' and r.check_in <= v_date
     order by u.name
       for update of r
  loop
    if v_res.folio_id is null then
      v_skipped := v_skipped + 1;
      v_ex := v_ex || jsonb_build_object('kind', 'no_folio', 'reservation_id', v_res.reservation_id,
        'unit_id', v_res.unit_id, 'room', v_res.unit_name, 'guest', v_res.guest_name,
        'message', v_res.unit_name || ' (' || v_res.guest_name || ') has no bill open, so no room charge was posted');
      continue;
    end if;
    if v_res.rate is null or v_res.rate <= 0 then
      v_skipped := v_skipped + 1;
      v_ex := v_ex || jsonb_build_object('kind', 'no_rate', 'reservation_id', v_res.reservation_id,
        'unit_id', v_res.unit_id, 'room', v_res.unit_name, 'guest', v_res.guest_name,
        'message', v_res.unit_name || ' has no rate, so no room charge was posted for ' || v_res.guest_name);
      continue;
    end if;

    insert into public.charges (folio_id, description, amount, business_date)
      values (v_res.folio_id, 'Room charge - ' || v_res.unit_name, v_res.rate, v_date)
      on conflict (folio_id, business_date)
        where business_date is not null and description like 'Room charge - %'
      do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 1 then
      update public.folios set balance = coalesce(balance, 0) + v_res.rate where id = v_res.folio_id;
      update public.reservations set balance = coalesce(balance, 0) + v_res.rate where id = v_res.reservation_id;
      v_rooms := v_rooms + 1;
      v_amount := v_amount + v_res.rate;
    end if;
  end loop;

  -- Step 3a: guests still checked in on or after their checkout date
  for v_res in
    select r.id as reservation_id, r.check_out, u.id as unit_id, u.name as unit_name, g.full_name as guest_name
      from public.reservations r
      join public.units u on u.id = r.unit_id
      join public.guests g on g.id = r.guest_id
     where r.property_id = v_property and r.status = 'checked_in' and r.check_out <= v_date
     order by u.name
  loop
    v_over := v_over + 1;
    v_ex := v_ex || jsonb_build_object('kind', 'overstay', 'reservation_id', v_res.reservation_id,
      'unit_id', v_res.unit_id, 'room', v_res.unit_name, 'guest', v_res.guest_name,
      'message', v_res.guest_name || ' in ' || v_res.unit_name || ' was due to leave on '
                 || to_char(v_res.check_out, 'FMDD Mon') || ' and is still checked in');
  end loop;

  -- Step 3b: confirmed bookings whose arrival date has passed (no-show candidates; nothing is changed)
  for v_res in
    select r.id as reservation_id, r.check_in, u.id as unit_id, u.name as unit_name, g.full_name as guest_name
      from public.reservations r
      join public.units u on u.id = r.unit_id
      join public.guests g on g.id = r.guest_id
     where r.property_id = v_property and r.status = 'confirmed' and r.check_in < v_date
     order by r.check_in
  loop
    v_noshow := v_noshow + 1;
    v_ex := v_ex || jsonb_build_object('kind', 'no_show_candidate', 'reservation_id', v_res.reservation_id,
      'unit_id', v_res.unit_id, 'room', v_res.unit_name, 'guest', v_res.guest_name,
      'message', v_res.guest_name || ' was due to arrive on ' || to_char(v_res.check_in, 'FMDD Mon')
                 || ' (' || v_res.unit_name || ') and has not checked in');
  end loop;

  -- Step 3c: departed guests who still owe money
  for v_res in
    select r.id as reservation_id, r.balance, u.id as unit_id, u.name as unit_name, g.full_name as guest_name
      from public.reservations r
      join public.units u on u.id = r.unit_id
      join public.guests g on g.id = r.guest_id
     where r.property_id = v_property and r.status = 'checked_out' and coalesce(r.balance, 0) > 0
     order by r.balance desc
  loop
    v_owing := v_owing + 1;
    v_ex := v_ex || jsonb_build_object('kind', 'owes', 'reservation_id', v_res.reservation_id,
      'unit_id', v_res.unit_id, 'room', v_res.unit_name, 'guest', v_res.guest_name, 'amount', v_res.balance,
      'message', v_res.guest_name || ' left ' || v_res.unit_name || ' and still owes GH₵ '
                 || to_char(v_res.balance, 'FM999G999G990D00'));
  end loop;

  -- Step 4: close the day
  v_result := jsonb_build_object(
    'already_closed', false,
    'business_date', v_date,
    'rooms_charged', v_rooms,
    'amount_charged', v_amount,
    'rooms_skipped', v_skipped,
    'exceptions_count', jsonb_array_length(v_ex),
    'counts', jsonb_build_object('no_rate_or_folio', v_skipped, 'overstay', v_over,
                                 'no_show_candidate', v_noshow, 'owes', v_owing),
    'exceptions', v_ex);

  update public.night_audits
     set status = 'closed', closed_at = now(), closed_by = v_uid, closed_by_name = v_actor,
         rooms_charged = v_rooms, amount_charged = v_amount, exceptions_count = jsonb_array_length(v_ex),
         results = v_result, run_by_scheduler = v_scheduler
   where id = v_audit.id;
  -- (the audit_row trigger on night_audits and charges writes the audit log)

  return v_result || jsonb_build_object('closed_at', now(), 'closed_by_name', v_actor);
end $$;

revoke execute on function public.run_night_audit(date) from public, anon;
grant  execute on function public.run_night_audit(date) to authenticated, service_role;

-- 4. OPTIONAL: schedule it at 03:00 Accra time (commented out: the owner decides) --------------
-- Enabling the pg_cron extension is a project-level change, so it is NOT switched on here.
-- Accra is UTC+0 all year, so '0 3 * * *' (UTC) is 03:00 in Accra.
-- To switch on, uncomment and run these lines (Supabase: Database > Extensions > pg_cron):
--
--   create extension if not exists pg_cron;
--   select cron.schedule('night-audit', '0 3 * * *', $$select public.run_night_audit()$$);
--
-- To switch off:  select cron.unschedule('night-audit');
--
-- Alternative with no extension: a Vercel cron (vercel.json "crons") calls a server route at 03:00 that
-- runs run_night_audit() with the service-role key. That needs a secret in Vercel and one more endpoint to
-- protect, so pg_cron is simpler. Until one of these is on, the audit runs only when a manager presses Run.

commit;
