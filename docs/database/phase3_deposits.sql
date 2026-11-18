-- NOT APPLIED. Phase 3: deposits for advance bookings. The owner approves before this runs.
-- Owner rule (2026-11-18): an advance booking pays its FIRST NIGHT as a deposit through a Paystack link. The booking
-- is held for 24 hours waiting for it, then released. Walk-ins pay on arrival, no deposit. Cancelled 48 hours or more
-- before arrival: the deposit is refunded. Later, or a no-show: the deposit is kept. Refunds need a second person.
--
-- Requires phase2_bookings.sql, phase3_lockdown_partA.sql, phase3_night_audit.sql and phase3_bank_transfer.sql.
-- One transaction. Safe to re-run. Paystack is NOT connected: no money moves here.
--
-- WHAT IT DOES
--   1. reservations gets deposit_due (first night = the room's rate x 1, fixed at booking time), deposit_due_by
--      (created + 24 hours) and deposit_status:
--         not_needed  walk-in / same-day booking, and every booking made before this script (nothing is owed)
--         waiting     advance booking, deposit not paid yet. Booking status is 'pending' (shown "Waiting for deposit").
--                     The room stays HELD: the no_overlapping_dates rule only ignores cancelled and no_show.
--         paid        a confirmed payment covers deposit_due. Booking status becomes 'confirmed'.
--         released    the hold ended (24 hours passed, or staff cancelled) with nothing paid.
--         refund_due  deposit was paid and the booking was cancelled 48 hours or more before arrival (Accra time).
--                     A second person approves the refund later; no money moves in this script.
--         kept        deposit was paid and the booking was cancelled later than that, or was a no-show.
--         refunded    reserved for the refund flow (nothing sets it yet).
--   2. create_reservation: an advance booking (arrival after today, property date) starts as pending / waiting with the
--      deposit. Same-day arrival is 'confirmed' / not_needed, as before. A room with no rate cannot take an advance
--      booking (no invented price): the error says to set the rate. Idempotency and every other rule are unchanged.
--      The result now also carries deposit_status, deposit_due and deposit_due_by.
--   3. release_unpaid_holds(): cancels waiting bookings whose deadline has passed, reason "No deposit within 24 hours",
--      frees the room, writes a 'hold_released' event (the audit_row trigger on reservations writes the audit row).
--      Callers: an owner or manager (aal2), or the scheduler. Reception cannot. Optional pg_cron line at the bottom.
--   4. Deposit paid: a trigger on payments. When a payment becomes confirmed (confirm_payment today, the Paystack
--      webhook later; both end in the same status change) and the confirmed payments on the booking add up to at least
--      deposit_due: deposit_status -> paid, booking -> confirmed, event 'deposit_paid'. A trigger is used so the
--      webhook needs no extra call and confirm_payment (and its no-self-confirm rule) is not touched at all.
--      If the money arrives AFTER the hold was released, the booking stays cancelled and deposit_status becomes
--      refund_due, so the money cannot be forgotten.
--   5. cancel_reservation / mark_no_show: as before, plus the deposit_status rules above. Pending (waiting) bookings
--      can now be cancelled too. mark_no_show is still for confirmed bookings only.
--
-- NOT built (say so, do not fake): refund_requests / the second-person approval flow. 'refund_due' is the queue the
-- app reads; the approval table and functions come with Paystack refunds. change_reservation still accepts
-- confirmed or checked-in bookings only (a waiting booking is cancelled and re-booked).
-- Bank transfer note: record_bank_transfer refuses an amount above what the bill owes, and a new booking owes 0, so a
-- deposit cannot be recorded as a bank transfer yet. Deposits come through Paystack.

begin;

-- 1. Columns -----------------------------------------------------------------------------------------------
alter table public.reservations
  add column if not exists deposit_due     numeric,
  add column if not exists deposit_due_by  timestamptz,
  add column if not exists deposit_status  text not null default 'not_needed';

alter table public.reservations drop constraint if exists reservations_deposit_status_check;
alter table public.reservations add constraint reservations_deposit_status_check
  check (deposit_status in ('not_needed', 'waiting', 'paid', 'released', 'refund_due', 'refunded', 'kept'));
alter table public.reservations drop constraint if exists reservations_deposit_due_check;
alter table public.reservations add constraint reservations_deposit_due_check
  check (deposit_due is null or deposit_due > 0);

create index if not exists reservations_deposit_waiting_idx
  on public.reservations (deposit_due_by) where deposit_status = 'waiting';

-- New history events
alter table public.reservation_events drop constraint if exists reservation_events_event_check;
alter table public.reservation_events add constraint reservation_events_event_check
  check (event in ('created', 'cancelled', 'no_show', 'changed', 'deposit_paid', 'hold_released', 'deposit_refund_due'));

-- 2. create_reservation ---------------------------------------------------------------------------------------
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
  v_unit    public.units;
  v_guest   uuid := p_guest_id;
  v_name    text := nullif(trim(coalesce(p_guest_name, '')), '');
  v_res     public.reservations;
  v_folio   uuid;
  v_tz      text;
  v_today   date;
  v_advance boolean;
  v_deposit numeric;
  v_by      timestamptz;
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
      'folio_id', (select id from folios where reservation_id = v_res.id limit 1), 'changed', false,
      'deposit_status', v_res.deposit_status, 'deposit_due', v_res.deposit_due, 'deposit_due_by', v_res.deposit_due_by);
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

  -- Deposit: an advance booking (arrival after today, property time) owes its first night, once.
  select coalesce(p.timezone, 'Africa/Accra') into v_tz from properties p where p.id = v_unit.property_id;
  v_tz      := coalesce(v_tz, 'Africa/Accra');
  v_today   := (now() at time zone v_tz)::date;
  v_advance := p_check_in > v_today;
  if v_advance then
    if v_unit.rate is null or v_unit.rate <= 0 then
      raise exception '% has no rate, so the deposit cannot be worked out. Set the room rate first.', v_unit.name
        using errcode = 'P0001';
    end if;
    v_deposit := round(v_unit.rate, 2);
    v_by      := now() + interval '24 hours';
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
    insert into reservations (property_id, guest_id, unit_id, check_in, check_out, status, balance, request_id, created_by,
                              deposit_due, deposit_due_by, deposit_status)
      values (v_unit.property_id, v_guest, p_unit_id, p_check_in, p_check_out,
              case when v_advance then 'pending' else 'confirmed' end, 0, p_request_id, auth.uid(),
              v_deposit, v_by, case when v_advance then 'waiting' else 'not_needed' end)
      returning * into v_res;
  exception
    when exclusion_violation then
      raise exception 'This unit is already booked for those dates.' using errcode = 'HMS03';
    when unique_violation then
      -- Lost a race with the same request id: return the winner
      select * into v_res from reservations where request_id = p_request_id;
      return json_build_object('reservation_id', v_res.id, 'guest_id', v_res.guest_id,
        'folio_id', (select id from folios where reservation_id = v_res.id limit 1), 'changed', false,
        'deposit_status', v_res.deposit_status, 'deposit_due', v_res.deposit_due, 'deposit_due_by', v_res.deposit_due_by);
  end;

  -- Folio starts empty. NO room charge here: the night audit posts one night at a time.
  insert into folios (reservation_id, balance, status) values (v_res.id, 0, 'open') returning id into v_folio;

  insert into reservation_events (reservation_id, event, actor_id, actor_name, details)
    values (v_res.id, 'created', auth.uid(), (select full_name from staff where id = auth.uid()),
            jsonb_build_object('unit_id', p_unit_id, 'check_in', p_check_in, 'check_out', p_check_out,
                               'deposit_due', v_deposit, 'deposit_due_by', v_by));

  return json_build_object('reservation_id', v_res.id, 'guest_id', v_guest, 'folio_id', v_folio, 'changed', true,
    'deposit_status', v_res.deposit_status, 'deposit_due', v_res.deposit_due, 'deposit_due_by', v_res.deposit_due_by);
end $$;

-- 3. Deposit paid: when a payment becomes confirmed -------------------------------------------------------------
create or replace function public.deposit_on_payment_confirmed() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r      public.reservations;
  v_res  uuid;
  v_paid numeric;
begin
  if new.status is distinct from 'confirmed' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status is not distinct from 'confirmed' then return new; end if;
  end if;

  select f.reservation_id into v_res from folios f where f.id = new.folio_id;
  if v_res is null then return new; end if;

  select * into r from reservations where id = v_res for update;
  if r.id is null or r.deposit_status not in ('waiting', 'released') or r.deposit_due is null then
    return new;
  end if;

  select coalesce(sum(p.amount), 0) into v_paid
    from payments p join folios f on f.id = p.folio_id
   where f.reservation_id = r.id and p.status = 'confirmed';
  if v_paid < r.deposit_due then return new; end if;

  if r.deposit_status = 'waiting' and r.status = 'pending' then
    update reservations set deposit_status = 'paid', status = 'confirmed' where id = r.id;
    insert into reservation_events (reservation_id, event, actor_id, actor_name, details)
      values (r.id, 'deposit_paid', auth.uid(), (select full_name from staff where id = auth.uid()),
              jsonb_build_object('payment_id', new.id, 'amount', new.amount, 'deposit_due', r.deposit_due));
  elsif r.deposit_status = 'released' then
    -- The hold was already released: the booking stays cancelled and the money is flagged to be given back.
    update reservations set deposit_status = 'refund_due' where id = r.id;
    insert into reservation_events (reservation_id, event, reason, actor_id, actor_name, details)
      values (r.id, 'deposit_refund_due', 'Deposit arrived after the hold was released', auth.uid(),
              (select full_name from staff where id = auth.uid()),
              jsonb_build_object('payment_id', new.id, 'amount', new.amount));
  end if;
  return new;
end $$;

drop trigger if exists payments_deposit on public.payments;
create trigger payments_deposit after insert or update of status on public.payments
  for each row execute function public.deposit_on_payment_confirmed();

-- 4. Release holds nobody paid for ---------------------------------------------------------------------------
create or replace function public.release_unpaid_holds()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := auth.uid();
  v_actor     text;
  v_scheduler boolean := false;
  r           record;
  x           public.reservations;
  v_paid      numeric;
  v_ids       jsonb := '[]'::jsonb;
  v_n         integer := 0;
begin
  if v_uid is not null then
    if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
      raise exception 'Only owners and managers can release unpaid holds' using errcode = '42501';
    end if;
    select full_name into v_actor from public.staff where id = v_uid;
  elsif coalesce(auth.role(), '') = 'service_role' or session_user in ('postgres', 'supabase_admin') then
    v_scheduler := true;
    v_actor := 'Automatic release';
  else
    raise exception 'Only owners and managers can release unpaid holds' using errcode = '42501';
  end if;

  for r in
    select id from public.reservations
     where deposit_status = 'waiting' and status = 'pending' and deposit_due_by is not null and deposit_due_by < now()
     order by deposit_due_by
  loop
    select * into x from public.reservations where id = r.id for update skip locked;
    continue when x.id is null or x.deposit_status <> 'waiting' or x.status <> 'pending' or x.deposit_due_by >= now();

    -- Safety: money already confirmed for it counts (the payment trigger normally got there first).
    select coalesce(sum(p.amount), 0) into v_paid
      from payments p join folios f on f.id = p.folio_id
     where f.reservation_id = x.id and p.status = 'confirmed';
    if v_paid >= x.deposit_due then
      update reservations set deposit_status = 'paid', status = 'confirmed' where id = x.id;
      insert into reservation_events (reservation_id, event, actor_id, actor_name, details)
        values (x.id, 'deposit_paid', v_uid, v_actor, jsonb_build_object('found_by', 'release_unpaid_holds', 'amount', v_paid));
      continue;
    end if;

    update reservations
       set status = 'cancelled', deposit_status = 'released',
           cancelled_at = now(), cancelled_by = v_uid, cancel_reason = 'No deposit within 24 hours'
     where id = x.id;
    insert into reservation_events (reservation_id, event, reason, actor_id, actor_name, details)
      values (x.id, 'hold_released', 'No deposit within 24 hours', v_uid, v_actor,
              jsonb_build_object('deposit_due', x.deposit_due, 'deposit_due_by', x.deposit_due_by, 'by_scheduler', v_scheduler));
    v_n := v_n + 1;
    v_ids := v_ids || to_jsonb(x.id);
  end loop;

  return jsonb_build_object('released', v_n, 'reservation_ids', v_ids, 'by_scheduler', v_scheduler);
end $$;

-- 5. cancel_reservation / mark_no_show --------------------------------------------------------------------------
--    48-hour rule: arrival is the START of the arrival date in Accra time (a deliberately simple, stated rule).
--    Cancelled at least 48 hours before that moment and the deposit was paid: refund_due. Otherwise paid: kept.
create or replace function public.cancel_reservation(p_reservation_id uuid, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_tz     text;
  v_dep    text;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can cancel bookings' using errcode = '42501';
  end if;
  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then raise exception 'Reservation not found' using errcode = 'P0001'; end if;
  if r.status = 'cancelled' then
    return json_build_object('reservation_id', r.id, 'status', r.status, 'changed', false, 'deposit_status', r.deposit_status);
  end if;
  if r.status not in ('confirmed', 'pending') then
    raise exception 'Only bookings that have not arrived can be cancelled (current status: %)', r.status using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Give a reason for the cancellation (at least 3 characters)' using errcode = 'P0001';
  end if;

  select coalesce(p.timezone, 'Africa/Accra') into v_tz from properties p where p.id = r.property_id;
  v_tz := coalesce(v_tz, 'Africa/Accra');

  v_dep := case r.deposit_status
    when 'waiting' then 'released'
    when 'paid' then
      case when (r.check_in::timestamp at time zone v_tz) - now() >= interval '48 hours' then 'refund_due' else 'kept' end
    else r.deposit_status
  end;

  update reservations
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason,
         deposit_status = v_dep
   where id = r.id;
  insert into reservation_events (reservation_id, event, reason, actor_id, actor_name, details)
    values (r.id, 'cancelled', v_reason, auth.uid(), (select full_name from staff where id = auth.uid()),
            jsonb_build_object('deposit_status', v_dep, 'deposit_due', r.deposit_due));

  return json_build_object('reservation_id', r.id, 'status', 'cancelled', 'changed', true, 'deposit_status', v_dep,
    'folio_balance', coalesce((select sum(balance) from folios where reservation_id = r.id), 0));
end $$;

create or replace function public.mark_no_show(p_reservation_id uuid, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_dep    text;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can mark a no-show' using errcode = '42501';
  end if;
  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then raise exception 'Reservation not found' using errcode = 'P0001'; end if;
  if r.status = 'no_show' then
    return json_build_object('reservation_id', r.id, 'status', r.status, 'changed', false, 'deposit_status', r.deposit_status);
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

  v_dep := case when r.deposit_status = 'paid' then 'kept' else r.deposit_status end;

  update reservations
     set status = 'no_show', no_show_at = now(), no_show_by = auth.uid(), no_show_reason = v_reason, deposit_status = v_dep
   where id = r.id;
  insert into reservation_events (reservation_id, event, reason, actor_id, actor_name, details)
    values (r.id, 'no_show', v_reason, auth.uid(), (select full_name from staff where id = auth.uid()),
            jsonb_build_object('deposit_status', v_dep));

  return json_build_object('reservation_id', r.id, 'status', 'no_show', 'changed', true, 'deposit_status', v_dep,
    'folio_balance', coalesce((select sum(balance) from folios where reservation_id = r.id), 0));
end $$;

-- 6. Grants -------------------------------------------------------------------------------------------------------
revoke execute on function public.create_reservation(uuid, uuid, date, date, uuid, text, text, text) from public, anon;
revoke execute on function public.cancel_reservation(uuid, text) from public, anon;
revoke execute on function public.mark_no_show(uuid, text) from public, anon;
revoke execute on function public.release_unpaid_holds() from public, anon;
revoke execute on function public.deposit_on_payment_confirmed() from public, anon, authenticated;
grant execute on function public.create_reservation(uuid, uuid, date, date, uuid, text, text, text) to authenticated;
grant execute on function public.cancel_reservation(uuid, text) to authenticated;
grant execute on function public.mark_no_show(uuid, text) to authenticated;
grant execute on function public.release_unpaid_holds() to authenticated;

commit;

-- 7. OPTIONAL: run the release every 15 minutes (NOT switched on) -------------------------------------------------
-- Same story as the night audit: pg_cron is a project-level extension, so it is not switched on here.
-- To switch on (Supabase: Database > Extensions > pg_cron), uncomment and run:
--
--   create extension if not exists pg_cron;
--   select cron.schedule('release-unpaid-holds', '*/15 * * * *', $$select public.release_unpaid_holds()$$);
--
-- To switch off:  select cron.unschedule('release-unpaid-holds');
-- Until it is on, an owner or manager can call release_unpaid_holds() by hand, and waiting bookings simply keep
-- holding their room past the deadline.
