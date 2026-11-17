-- Phase 3: take a CASH payment at the front desk.  NOT YET APPLIED (dry-run only).
-- Run AFTER phase3_cash_shifts.sql (needs payments.recorded_by / cash_shift_id and its trigger).
-- Requires front_desk_and_payments.sql, phase2_bookings.sql, phase1_roles_and_audit.sql. One transaction. Safe to re-run.
--
-- WHAT THIS ADDS
--   record_cash_payment(reservation, amount, request id): the ONLY way the app records money.
--   Cash only. MoMo and card will arrive through Paystack; bank transfer later through Finance.
--
-- DECISIONS FOR THE OWNER (defaults chosen so it works today)
--   1. Cash is recorded as CONFIRMED straight away (not pending). The cash is in the drawer in the
--      receptionist's hand, and it is checked later by the blind count and a second person's review
--      of the shift. If it stayed 'pending', the guest's balance would not drop, the screen would
--      still say "still to pay", and the guest could be asked twice. confirm_payment is for money that
--      arrives from outside (MoMo/bank) and needs finance to check it; cash does not. The balance is
--      updated exactly as confirm_payment does it (folio, then reservation total).
--   2. Allowed when the booking is 'confirmed' or 'checked_in'. A checked-out booking is closed:
--      late money goes through Finance. Cancelled / no-show bookings take no payment here.
--      NOTE: because rooms are charged one night at a time, a booking that has not started usually
--      owes 0, so there is normally nothing to take for it. The screen only offers "Take payment"
--      when something is owed.
--   3. Paying MORE than is owed is refused with a plain message. The system has no change-giving or
--      guest-credit logic, so a deposit before arrival cannot be taken yet (say if you want deposits).
--   4. A payment is applied to the one folio of the booking that owes the most. (Bookings have one folio today.)
--   5. The "no open shift" message is changed to: "Open your cash drawer first" (replaces the
--      wording in phase3_cash_shifts.sql; the rule is unchanged).
--   6. No update or delete path: payments are not editable by the app. Mistakes are fixed by a
--      refund / correction through Finance, never by changing the row.
--
-- Errors meant for people use SQLSTATE P0001 so the app shows their text as written.

begin;

-- 1. Columns: request id (double-tap guard) and receipt number -----------------------------------
alter table public.payments
  add column if not exists request_id uuid,
  add column if not exists receipt_no text;

create unique index if not exists payments_request_id_key on public.payments (request_id) where request_id is not null;
create unique index if not exists payments_receipt_no_key on public.payments (receipt_no) where receipt_no is not null;
create sequence if not exists public.payment_receipt_seq;

-- 2. Plainer words when there is no open shift ------------------------------------------------------
create or replace function public.payments_link_cash_shift() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_shift uuid;
begin
  if new.recorded_by is null then
    new.recorded_by := auth.uid();
  end if;
  if lower(btrim(new.method)) <> 'cash' then
    new.cash_shift_id := null;     -- only cash belongs to a drawer
    return new;
  end if;
  select id into v_shift from cash_shifts
   where opened_by = new.recorded_by and status = 'open'
   for share;
  if v_shift is null then
    raise exception 'Open your cash drawer first' using errcode = 'P0001';
  end if;
  new.cash_shift_id := v_shift;
  return new;
end $$;

-- 3. Take a cash payment ------------------------------------------------------------------------------
create or replace function public.record_cash_payment(p_reservation_id uuid, p_amount numeric, p_request_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  f public.folios;
  p public.payments;
  v_amount numeric;
  v_owed numeric;
  v_new numeric;
  v_receipt text;
  v_text text;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can take payments' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'A request id is required' using errcode = 'P0001';
  end if;

  -- Double tap: the same request returns the first payment and records nothing new
  select * into p from payments where request_id = p_request_id;
  if p.id is not null then
    if p.recorded_by is distinct from auth.uid() then
      raise exception 'That request belongs to someone else' using errcode = 'P0001';
    end if;
    return json_build_object('payment_id', p.id, 'receipt_no', p.receipt_no, 'amount', p.amount, 'changed', false,
      'balance', (select coalesce(sum(balance), 0) from folios where reservation_id = p_reservation_id));
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter an amount more than zero' using errcode = 'P0001';
  end if;
  if p_amount <> round(p_amount, 2) then
    raise exception 'Enter pesewas with two digits at most, for example 150.50' using errcode = 'P0001';
  end if;
  if p_amount > 1000000 then
    raise exception 'That amount is too large. Check it and try again.' using errcode = 'P0001';
  end if;
  v_amount := round(p_amount, 2);

  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then
    raise exception 'Reservation not found' using errcode = 'P0001';
  end if;
  if r.status not in ('confirmed', 'checked_in') then
    raise exception 'Payments can only be taken for a booked or staying guest' using errcode = 'P0001';
  end if;

  -- The folio that owes the most (locked: two people paying the same bill queue here)
  select * into f from folios
   where reservation_id = r.id
   order by coalesce(balance, 0) desc, id
   limit 1
   for update;
  if f.id is null then
    raise exception 'This booking has no bill yet, so there is nothing to pay' using errcode = 'P0001';
  end if;
  v_owed := coalesce(f.balance, 0);
  if v_owed <= 0 then
    raise exception 'Nothing is owed on this booking' using errcode = 'P0001';
  end if;
  if v_amount > v_owed then
    v_text := trim(to_char(v_owed, 'FM999,999,990.00'));
    raise exception 'That is more than the guest owes (GH% %). Enter GH% % or less.', chr(8373), v_text, chr(8373), v_text
      using errcode = 'P0001';
  end if;

  v_receipt := 'MCI-' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0');

  begin
    -- The cash-shift trigger links the open drawer, or refuses with "Open your cash drawer first"
    insert into payments (folio_id, amount, method, status, request_id, receipt_no)
      values (f.id, v_amount, 'cash', 'confirmed', p_request_id, v_receipt)
      returning * into p;
  exception when unique_violation then
    select * into p from payments where request_id = p_request_id;
    return json_build_object('payment_id', p.id, 'receipt_no', p.receipt_no, 'amount', p.amount, 'changed', false,
      'balance', (select coalesce(sum(balance), 0) from folios where reservation_id = r.id));
  end;

  -- Same arithmetic as confirm_payment
  v_new := v_owed - v_amount;
  update folios set balance = v_new, status = case when v_new <= 0 then 'settled' else 'open' end where id = f.id;
  update reservations
     set balance = (select coalesce(sum(balance), 0) from folios where reservation_id = r.id)
   where id = r.id;

  return json_build_object(
    'payment_id', p.id, 'receipt_no', v_receipt, 'amount', v_amount, 'changed', true,
    'balance', (select coalesce(sum(balance), 0) from folios where reservation_id = r.id));
end $$;

revoke execute on function public.record_cash_payment(uuid, numeric, uuid) from public, anon;
grant  execute on function public.record_cash_payment(uuid, numeric, uuid) to authenticated;

-- The audit trail: payments already carry the audit_row trigger (phase1_roles_and_audit.sql), so the
-- insert above is written to audit_log with who, when and the full row. Re-asserted here so this
-- script never depends on that list being complete.
drop trigger if exists audit_row on public.payments;
create trigger audit_row after insert or update or delete on public.payments
  for each row execute function public.audit_row();

commit;
