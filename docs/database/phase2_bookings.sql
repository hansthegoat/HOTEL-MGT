-- APPLIED to production 2026-11-17 (owner approved; dry run with rollback passed first).
-- Phase 2: bookings without double charging, plus recorded cancel / no-show / change.
-- New SQLSTATE: HMS03 = unit already booked (HMS01 = checkout reason, HMS02 = PIN lockout).
-- Requires security_hardening.sql, front_desk_and_payments.sql, checkout_balance_reason.sql and
-- phase1_roles_and_audit.sql. One transaction. Safe to re-run. Apply BEFORE phase2_housekeeping.sql
-- (order between the two does not matter technically, but bookings is the money fix).
--
-- Safe to apply before the new client ships: nothing existing is replaced or removed except the
-- no_overlapping_dates constraint, which is recreated with the SAME rule plus "ignore cancelled and
-- no-show bookings" (so a cancelled booking frees the room). The old app keeps working unchanged.
--
-- =====================================================================================
-- CHARGING MODEL (owner decision, NIGHTLY charging)
-- =====================================================================================
--   * Creating a booking posts NO charges. The folio starts at balance 0.
--   * The ONLY thing that posts room charges is run_night_audit(): one night's rate per
--     checked-in stay per night ("Room charge - <unit>", at most one per folio per day).
--   * If a guest checks in and the night audit runs that night, that is night 1. The guest is
--     not charged for the night they leave: checkout happens before that night's audit.
--   * Caveat to tell the front desk: a guest checked in AFTER the night audit has already run
--     for the day is charged from the next audit (the first night is missed). Run the audit
--     last, after the evening check-ins.
--   * MEANING OF "BALANCE":  balance = charges posted so far  -  confirmed payments.
--       folios.balance        = sum(charges.amount) - sum(confirmed payments.amount) for that folio
--       reservations.balance  = sum(folios.balance) for the reservation
--     A positive balance is money the guest owes for nights ALREADY stayed. It is not the price of
--     the whole stay, so a future booking correctly shows 0. A negative balance is a credit
--     (a deposit or overpayment). confirm_payment() subtracts, run_night_audit() adds.
--   * checkout_reservation() is unchanged and consistent with this: it asks for a reason only if the
--     folios still owe money (balance > 0) for nights actually stayed.
--   * folio_ledger_check() below recomputes the expected balance so drift can be spotted.
-- =====================================================================================

-- Errors meant for people use SQLSTATE P0001 so the app shows their text (see src/lib/errors.ts).

begin;

-- 1. Columns and the history table ----------------------------------------------------------
alter table public.reservations
  add column if not exists request_id      uuid,
  add column if not exists created_by      uuid references public.staff (id) on delete set null,
  add column if not exists cancelled_at    timestamptz,
  add column if not exists cancelled_by    uuid references public.staff (id) on delete set null,
  add column if not exists cancel_reason   text,
  add column if not exists no_show_at      timestamptz,
  add column if not exists no_show_by      uuid references public.staff (id) on delete set null,
  add column if not exists no_show_reason  text;

-- Double-submit guard: the same client request id can only ever create one reservation
create unique index if not exists reservations_request_id_key
  on public.reservations (request_id) where request_id is not null;

create table if not exists public.reservation_events (
  id             bigint generated always as identity primary key,
  reservation_id uuid not null references public.reservations (id),
  event          text not null check (event in ('created', 'cancelled', 'no_show', 'changed')),
  reason         text,
  actor_id       uuid,
  actor_name     text,
  details        jsonb not null default '{}'::jsonb,
  at             timestamptz not null default now()
);
create index if not exists reservation_events_res_idx on public.reservation_events (reservation_id, at desc);

alter table public.reservation_events enable row level security;
revoke all on public.reservation_events from anon, authenticated;
grant select on public.reservation_events to authenticated;
drop policy if exists "Staff can view reservation events" on public.reservation_events;
create policy "Staff can view reservation events" on public.reservation_events
  for select to authenticated using (public.is_staff());
-- No insert/update/delete policy: rows are written only by the functions below.

-- 2. Cancelled and no-show bookings must not block the room -----------------------------------
--    The old constraint counted every row, so a cancelled booking kept the dates locked forever.
--    Same overlap rule (half-open dates: a guest leaving 5th and one arriving 5th is fine).
alter table public.reservations drop constraint if exists no_overlapping_dates;
alter table public.reservations add constraint no_overlapping_dates
  exclude using gist (unit_id with =, daterange(check_in, check_out) with &&)
  where (status not in ('cancelled', 'no_show'));

-- 3. create_reservation ----------------------------------------------------------------------
create or replace function public.create_reservation(
  p_request_id  uuid,
  p_unit_id     uuid,
  p_check_in    date,
  p_check_out   date,
  p_guest_id    uuid default null,
  p_guest_name  text default null,
  p_guest_phone text default null,
  p_guest_email text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_unit   public.units;
  v_guest  uuid := p_guest_id;
  v_name   text := nullif(trim(coalesce(p_guest_name, '')), '');
  v_res    public.reservations;
  v_folio  uuid;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can create bookings' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'A request id is required' using errcode = 'P0001';
  end if;

  -- Idempotency: a repeat of the same request returns the original booking, creates nothing.
  select * into v_res from reservations where request_id = p_request_id;
  if v_res.id is not null then
    return json_build_object('reservation_id', v_res.id, 'guest_id', v_res.guest_id,
      'folio_id', (select id from folios where reservation_id = v_res.id limit 1), 'changed', false);
  end if;

  -- Dates
  if p_check_in is null or p_check_out is null then
    raise exception 'Check-in and check-out dates are required' using errcode = 'P0001';
  end if;
  if p_check_out <= p_check_in then
    raise exception 'Check-out must be after check-in' using errcode = 'P0001';
  end if;
  if p_check_in < current_date then
    raise exception 'Check-in cannot be in the past' using errcode = 'P0001';
  end if;
  if p_check_out - p_check_in > 365 then
    raise exception 'A stay cannot be longer than 365 nights' using errcode = 'P0001';
  end if;

  -- Lock the unit row: two people booking the same unit queue here, so the overlap check below
  -- cannot be raced. (The exclusion constraint is the final backstop.)
  select * into v_unit from units where id = p_unit_id for update;
  if v_unit.id is null then
    raise exception 'Unit not found' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from reservations o
    where o.unit_id = p_unit_id
      and o.status not in ('cancelled', 'no_show')
      and daterange(o.check_in, o.check_out) && daterange(p_check_in, p_check_out)
  ) then
    raise exception 'This unit is already booked for those dates.' using errcode = 'HMS03';
  end if;

  -- Guest: existing, or create one
  if v_guest is not null then
    if not exists (select 1 from guests where id = v_guest) then
      raise exception 'Guest not found' using errcode = 'P0001';
    end if;
  else
    if v_name is null or char_length(v_name) < 2 then
      raise exception 'Guest name is required' using errcode = 'P0001';
    end if;
    insert into guests (full_name, phone, email)
      values (v_name, nullif(trim(coalesce(p_guest_phone, '')), ''), nullif(trim(coalesce(p_guest_email, '')), ''))
      returning id into v_guest;
  end if;

  begin
    insert into reservations (property_id, guest_id, unit_id, check_in, check_out, status, balance, request_id, created_by)
      values (v_unit.property_id, v_guest, p_unit_id, p_check_in, p_check_out, 'confirmed', 0, p_request_id, auth.uid())
      returning * into v_res;
  exception
    when exclusion_violation then
      raise exception 'This unit is already booked for those dates.' using errcode = 'HMS03';
    when unique_violation then
      -- Lost a race with the same request id: return the winner
      select * into v_res from reservations where request_id = p_request_id;
      return json_build_object('reservation_id', v_res.id, 'guest_id', v_res.guest_id,
        'folio_id', (select id from folios where reservation_id = v_res.id limit 1), 'changed', false);
  end;

  -- Folio starts empty. NO room charge here: the night audit posts one night at a time.
  insert into folios (reservation_id, balance, status) values (v_res.id, 0, 'open') returning id into v_folio;

  insert into reservation_events (reservation_id, event, actor_id, actor_name, details)
    values (v_res.id, 'created', auth.uid(), (select full_name from staff where id = auth.uid()),
            jsonb_build_object('unit_id', p_unit_id, 'check_in', p_check_in, 'check_out', p_check_out));

  return json_build_object('reservation_id', v_res.id, 'guest_id', v_guest, 'folio_id', v_folio, 'changed', true);
end $$;

-- 4. cancel_reservation / mark_no_show ------------------------------------------------------
--    Only confirmed bookings (not yet arrived). Money is NOT touched: with nightly charging a
--    confirmed booking normally carries no charge; any deposit or legacy charge is returned in
--    folio_balance so the screen can tell the user finance must review it.
create or replace function public.cancel_reservation(p_reservation_id uuid, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can cancel bookings' using errcode = '42501';
  end if;
  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then raise exception 'Reservation not found' using errcode = 'P0001'; end if;
  if r.status = 'cancelled' then
    return json_build_object('reservation_id', r.id, 'status', r.status, 'changed', false);
  end if;
  if r.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be cancelled (current status: %)', r.status using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Give a reason for the cancellation (at least 3 characters)' using errcode = 'P0001';
  end if;

  update reservations
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason
   where id = r.id;
  insert into reservation_events (reservation_id, event, reason, actor_id, actor_name)
    values (r.id, 'cancelled', v_reason, auth.uid(), (select full_name from staff where id = auth.uid()));

  return json_build_object('reservation_id', r.id, 'status', 'cancelled', 'changed', true,
    'folio_balance', coalesce((select sum(balance) from folios where reservation_id = r.id), 0));
end $$;

create or replace function public.mark_no_show(p_reservation_id uuid, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can mark a no-show' using errcode = '42501';
  end if;
  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then raise exception 'Reservation not found' using errcode = 'P0001'; end if;
  if r.status = 'no_show' then
    return json_build_object('reservation_id', r.id, 'status', r.status, 'changed', false);
  end if;
  if r.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be marked no-show (current status: %)', r.status using errcode = 'P0001';
  end if;
  if r.check_in > current_date then
    raise exception 'The guest is not due yet. A no-show can only be recorded on or after the arrival date.' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Give a reason (at least 3 characters)' using errcode = 'P0001';
  end if;

  update reservations
     set status = 'no_show', no_show_at = now(), no_show_by = auth.uid(), no_show_reason = v_reason
   where id = r.id;
  insert into reservation_events (reservation_id, event, reason, actor_id, actor_name)
    values (r.id, 'no_show', v_reason, auth.uid(), (select full_name from staff where id = auth.uid()));

  return json_build_object('reservation_id', r.id, 'status', 'no_show', 'changed', true,
    'folio_balance', coalesce((select sum(balance) from folios where reservation_id = r.id), 0));
end $$;

-- 5. change_reservation: new dates and/or room, availability re-checked, reason recorded ------
--    Confirmed bookings: any dates and room. Checked-in stays: only the check-out date may move
--    (same room, same arrival). Charges are nightly, so no money changes here.
create or replace function public.change_reservation(
  p_reservation_id uuid,
  p_unit_id        uuid,
  p_check_in       date,
  p_check_out      date,
  p_reason         text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  v_unit public.units;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can change bookings' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Give a reason for the change (at least 3 characters)' using errcode = 'P0001';
  end if;
  if p_check_in is null or p_check_out is null or p_unit_id is null then
    raise exception 'Room and dates are required' using errcode = 'P0001';
  end if;
  if p_check_out <= p_check_in then
    raise exception 'Check-out must be after check-in' using errcode = 'P0001';
  end if;
  if p_check_out - p_check_in > 365 then
    raise exception 'A stay cannot be longer than 365 nights' using errcode = 'P0001';
  end if;

  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then raise exception 'Reservation not found' using errcode = 'P0001'; end if;
  if r.status = 'checked_in' then
    if p_unit_id <> r.unit_id or p_check_in <> r.check_in then
      raise exception 'A guest who is already checked in can only have the check-out date changed' using errcode = 'P0001';
    end if;
  elsif r.status <> 'confirmed' then
    raise exception 'Only confirmed or checked-in bookings can be changed (current status: %)', r.status using errcode = 'P0001';
  end if;
  if r.status = 'confirmed' and p_check_in < current_date then
    raise exception 'Check-in cannot be in the past' using errcode = 'P0001';
  end if;
  if p_unit_id = r.unit_id and p_check_in = r.check_in and p_check_out = r.check_out then
    return json_build_object('reservation_id', r.id, 'changed', false);
  end if;

  select * into v_unit from units where id = p_unit_id for update;
  if v_unit.id is null then raise exception 'Unit not found' using errcode = 'P0001'; end if;

  if exists (
    select 1 from reservations o
    where o.unit_id = p_unit_id and o.id <> r.id
      and o.status not in ('cancelled', 'no_show')
      and daterange(o.check_in, o.check_out) && daterange(p_check_in, p_check_out)
  ) then
    raise exception 'That unit is already booked for those dates.' using errcode = 'HMS03';
  end if;

  begin
    update reservations set unit_id = p_unit_id, check_in = p_check_in, check_out = p_check_out where id = r.id;
  exception when exclusion_violation then
    raise exception 'That unit is already booked for those dates.' using errcode = 'HMS03';
  end;

  insert into reservation_events (reservation_id, event, reason, actor_id, actor_name, details)
    values (r.id, 'changed', v_reason, auth.uid(), (select full_name from staff where id = auth.uid()),
      jsonb_build_object(
        'old', jsonb_build_object('unit_id', r.unit_id, 'check_in', r.check_in, 'check_out', r.check_out),
        'new', jsonb_build_object('unit_id', p_unit_id, 'check_in', p_check_in, 'check_out', p_check_out)));

  return json_build_object('reservation_id', r.id, 'changed', true);
end $$;

-- 6. folio_ledger_check: read-only. Does the stored balance equal charges - confirmed payments? -
create or replace function public.folio_ledger_check(p_reservation_id uuid)
returns table (folio_id uuid, charges_total numeric, payments_total numeric,
               stored_balance numeric, expected_balance numeric, drift numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_staff_role(array['owner','manager','finance','reception']::public.staff_role[]) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select f.id,
           coalesce((select sum(c.amount) from charges c where c.folio_id = f.id), 0),
           coalesce((select sum(p.amount) from payments p where p.folio_id = f.id and p.status = 'confirmed'), 0),
           coalesce(f.balance, 0),
           coalesce((select sum(c.amount) from charges c where c.folio_id = f.id), 0)
             - coalesce((select sum(p.amount) from payments p where p.folio_id = f.id and p.status = 'confirmed'), 0),
           coalesce(f.balance, 0)
             - (coalesce((select sum(c.amount) from charges c where c.folio_id = f.id), 0)
                - coalesce((select sum(p.amount) from payments p where p.folio_id = f.id and p.status = 'confirmed'), 0))
    from folios f where f.reservation_id = p_reservation_id;
end $$;

-- 7. Grants -----------------------------------------------------------------------------------
revoke execute on function public.create_reservation(uuid, uuid, date, date, uuid, text, text, text) from public, anon;
revoke execute on function public.cancel_reservation(uuid, text) from public, anon;
revoke execute on function public.mark_no_show(uuid, text) from public, anon;
revoke execute on function public.change_reservation(uuid, uuid, date, date, text) from public, anon;
revoke execute on function public.folio_ledger_check(uuid) from public, anon;
grant execute on function public.create_reservation(uuid, uuid, date, date, uuid, text, text, text) to authenticated;
grant execute on function public.cancel_reservation(uuid, text) to authenticated;
grant execute on function public.mark_no_show(uuid, text) to authenticated;
grant execute on function public.change_reservation(uuid, uuid, date, date, text) to authenticated;
grant execute on function public.folio_ledger_check(uuid) to authenticated;

-- 8. After create_reservation is live and the client uses it, direct booking inserts can be shut:
--    (left for a later step so the CURRENT app keeps working until the new client ships)
--    drop policy "Front office creates bookings" on public.reservations;
--    drop policy "Front office opens folios"     on public.folios;
--    drop policy "Front office adds charges"     on public.charges;

commit;
