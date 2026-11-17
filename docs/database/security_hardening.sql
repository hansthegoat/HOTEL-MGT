-- Security hardening for Megalos Charis Inn HMS (project splpjwumqtfwsvdlgauo)
-- Findings (2026-11-17):
--   * Every "view" policy is `USING (true)` for role `public`, so ANYONE with the anon key
--     (it ships in the browser bundle) can read guests, reservations, payments, folios, charges...
--   * "Staff can insert guests" allows anonymous inserts.
--   * run_night_audit() is SECURITY DEFINER, executable by `anon`, has no role check, no
--     search_path, and no idempotency: anyone can call it repeatedly to post room charges.
-- Run in one go (it is wrapped in a transaction). Safe to re-run.

begin;

-- Helpers ---------------------------------------------------------------------------
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where id = auth.uid());
$$;

create or replace function public.has_staff_role(roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where id = auth.uid() and role = any (roles));
$$;

revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.has_staff_role(public.staff_role[]) from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.has_staff_role(public.staff_role[]) to authenticated;

-- Read access: signed-in staff only ---------------------------------------------------
drop policy if exists "Staff can view charges"      on public.charges;
drop policy if exists "Staff can view folios"       on public.folios;
drop policy if exists "Staff can view guests"       on public.guests;
drop policy if exists "Anyone can view tasks"       on public.housekeeping_tasks;
drop policy if exists "Staff can view audits"       on public.night_audits;
drop policy if exists "Staff can view payments"     on public.payments;
drop policy if exists "Staff can view properties"   on public.properties;
drop policy if exists "Staff can view reservations" on public.reservations;
drop policy if exists "Staff can view units"        on public.units;

create policy "Staff can view charges"      on public.charges            for select to authenticated using (public.is_staff());
create policy "Staff can view folios"       on public.folios             for select to authenticated using (public.is_staff());
create policy "Staff can view guests"       on public.guests             for select to authenticated using (public.is_staff());
create policy "Staff can view tasks"        on public.housekeeping_tasks for select to authenticated using (public.is_staff());
create policy "Staff can view audits"       on public.night_audits       for select to authenticated using (public.is_staff());
create policy "Staff can view payments"     on public.payments           for select to authenticated using (public.is_staff());
create policy "Staff can view properties"   on public.properties         for select to authenticated using (public.is_staff());
create policy "Staff can view reservations" on public.reservations       for select to authenticated using (public.is_staff());
create policy "Staff can view units"        on public.units              for select to authenticated using (public.is_staff());

-- Guest creation: front-office roles only, never anonymous
drop policy if exists "Staff can insert guests" on public.guests;
create policy "Staff can insert guests" on public.guests for insert to authenticated
  with check (public.has_staff_role(array['owner','manager','reception']::public.staff_role[]));

-- Night audit: managers only, fixed search_path, at most one room charge per folio per day --
create or replace function public.run_night_audit(p_property_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_res record;
  v_count int := 0;
  v_total numeric := 0;
  v_rate numeric;
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only owners and managers can run the night audit' using errcode = '42501';
  end if;

  for v_res in
    select r.id, f.id as folio_id, u.name as unit_name, u.rate
    from reservations r
    join folios f on f.reservation_id = r.id
    join units u on u.id = r.unit_id
    where r.status = 'checked_in' and r.property_id = p_property_id
    for update of f
  loop
    -- Idempotency: skip folios that already received tonight's room charge
    continue when exists (
      select 1 from charges c
      where c.folio_id = v_res.folio_id
        and c.description like 'Room charge - %'
        and c.created_at::date = current_date
    );

    v_rate := coalesce(v_res.rate, 500);
    insert into charges (folio_id, description, amount)
      values (v_res.folio_id, 'Room charge - ' || v_res.unit_name, v_rate);
    update folios set balance = coalesce(balance, 0) + v_rate where id = v_res.folio_id;
    update reservations set balance = coalesce(balance, 0) + v_rate where id = v_res.id;

    v_count := v_count + 1;
    v_total := v_total + v_rate;
  end loop;

  return json_build_object('charges_posted', v_count, 'total_revenue', v_total);
end $$;

revoke execute on function public.run_night_audit(uuid) from public, anon;
grant execute on function public.run_night_audit(uuid) to authenticated;

commit;
