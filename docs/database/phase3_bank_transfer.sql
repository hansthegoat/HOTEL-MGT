-- NOT APPLIED. Phase 3: bank transfers for companies. The inn is cashless: MoMo and card will come through
-- Paystack (a server function marks them confirmed). A company that pays by bank transfer is the one
-- manual path, and it needs two people: Finance (or the owner or a manager) records the transfer from the bank
-- statement, then a DIFFERENT person confirms it. Only then does the guest's balance go down.
-- Requires phase1_roles_and_audit.sql (has_staff_role, audit_row) and front_desk_and_payments.sql (confirm_payment).
-- Safe to re-run. One transaction: it all applies or none of it does.
--
-- What it does
--   1. payments gets: recorded_by, confirmed_by, confirmed_at, request_id, receipt_no (MCI-000123), payer_name, paid_on.
--   2. Every new payment gets a receipt number from a sequence.
--   3. record_bank_transfer(...): records a PENDING transfer. The balance does not move.
--   4. confirm_payment(...): same as before, plus: the person who recorded a payment can never confirm it.
--   5. Nobody signed in can insert, update or delete payments directly: only these functions write.
--
-- The app talks to the first two through src/lib/api/payments.ts and src/lib/api/finance.ts.

begin;

-- 1. Columns ---------------------------------------------------------------------------------------------
alter table public.payments add column if not exists recorded_by  uuid;
alter table public.payments add column if not exists confirmed_by  uuid;
alter table public.payments add column if not exists confirmed_at  timestamptz;
alter table public.payments add column if not exists request_id    uuid;
alter table public.payments add column if not exists receipt_no    text;
alter table public.payments add column if not exists payer_name    text;
alter table public.payments add column if not exists paid_on       date;

-- a double tap of the same request records once
create unique index if not exists payments_request_id_key on public.payments (request_id) where request_id is not null;
-- one bank reference is one transfer: the same reference cannot be recorded twice (spaces and capitals ignored)
create unique index if not exists payments_bank_reference_key
  on public.payments (lower(btrim(reference))) where method = 'bank_transfer';
create unique index if not exists payments_receipt_no_key on public.payments (receipt_no) where receipt_no is not null;

-- 2. Receipt numbers: MCI-000001, MCI-000002 ... -------------------------------------------------------------
create sequence if not exists public.payment_receipt_seq;

create or replace function public.set_payment_receipt() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.receipt_no is null then
    new.receipt_no := 'MCI-' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0');
  end if;
  return new;
end $$;

drop trigger if exists payments_receipt on public.payments;
create trigger payments_receipt before insert on public.payments
  for each row execute function public.set_payment_receipt();

-- 3. Record a bank transfer (pending; the balance does not change yet) ---------------------------------------
create or replace function public.record_bank_transfer(
  p_reservation_id uuid,
  p_amount         numeric,
  p_bank_reference text,
  p_paid_on        date,
  p_request_id     uuid,
  p_payer_name     text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_ref     text := btrim(coalesce(p_bank_reference, ''));
  v_payer   text := nullif(btrim(coalesce(p_payer_name, '')), '');
  r         public.reservations;
  f         public.folios;
  pay       public.payments;
  v_waiting numeric;
begin
  if not public.has_staff_role(array['owner','manager','finance']::public.staff_role[]) then
    raise exception 'Only finance staff, managers and owners can record a bank transfer' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'A request id is needed so a double tap records once' using errcode = 'P0001';
  end if;

  -- The same request again (double tap, retry): hand back what was recorded, change nothing.
  select * into pay from public.payments where request_id = p_request_id;
  if found then
    if pay.recorded_by is distinct from auth.uid() then
      raise exception 'That request belongs to someone else' using errcode = '42501';
    end if;
    return json_build_object('payment_id', pay.id, 'receipt_no', pay.receipt_no, 'amount', pay.amount,
                             'status', pay.status, 'changed', false);
  end if;

  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'The amount must be more than zero, with at most two decimals' using errcode = 'P0001';
  end if;
  if v_ref = '' then
    raise exception 'Write the bank reference from the statement' using errcode = 'P0001';
  end if;
  if char_length(v_ref) > 60 then
    raise exception 'The bank reference is too long' using errcode = 'P0001';
  end if;
  if v_payer is not null and char_length(v_payer) > 120 then
    raise exception 'The company name is too long' using errcode = 'P0001';
  end if;
  if p_paid_on is null or p_paid_on > current_date then
    raise exception 'The date paid cannot be in the future' using errcode = 'P0001';
  end if;

  select * into r from public.reservations where id = p_reservation_id for update;
  if r.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if r.status in ('cancelled', 'no_show') then
    raise exception 'This booking is cancelled, so it cannot take a payment' using errcode = 'P0001';
  end if;

  select * into f from public.folios where reservation_id = r.id order by created_at limit 1 for update;
  if f.id is null then
    raise exception 'This booking has no bill yet' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.payments
              where method = 'bank_transfer' and lower(btrim(reference)) = lower(v_ref)) then
    raise exception 'A bank transfer with this reference is already recorded' using errcode = 'P0001';
  end if;

  -- Not more than the bill still owes, counting transfers already waiting for their second person.
  select coalesce(sum(amount), 0) into v_waiting
    from public.payments where folio_id = f.id and status = 'pending';
  if p_amount > coalesce(f.balance, 0) - v_waiting then
    raise exception 'That is more than the booking still owes (GH₵ % after payments already waiting)',
      greatest(coalesce(f.balance, 0) - v_waiting, 0) using errcode = 'P0001';
  end if;

  insert into public.payments (folio_id, amount, method, status, reference, recorded_by, request_id, payer_name, paid_on)
  values (f.id, p_amount, 'bank_transfer', 'pending', v_ref, auth.uid(), p_request_id, v_payer, p_paid_on)
  returning * into pay;
  -- the audit_row trigger on payments writes the audit entry for this insert

  return json_build_object('payment_id', pay.id, 'receipt_no', pay.receipt_no, 'amount', pay.amount,
                           'status', pay.status, 'changed', true);
end $$;

-- 4. Confirm: as before, but never by the person who recorded it ----------------------------------------------
create or replace function public.confirm_payment(p_payment_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  p public.payments;
  f public.folios;
  v_balance numeric;
begin
  if not public.has_staff_role(array['owner','manager','finance']::public.staff_role[]) then
    raise exception 'Only finance staff, managers and owners can confirm payments' using errcode = '42501';
  end if;

  select * into p from payments where id = p_payment_id for update;
  if p.id is null then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if p.status = 'confirmed' then
    select balance into v_balance from folios where id = p.folio_id;
    return json_build_object('payment_id', p.id, 'status', p.status, 'changed', false, 'folio_balance', v_balance);
  end if;
  if p.recorded_by is not null and p.recorded_by = auth.uid() then
    raise exception 'You recorded this payment, so someone else has to confirm it' using errcode = 'P0001';
  end if;
  if p.amount is null or p.amount <= 0 then
    raise exception 'Payment amount must be positive' using errcode = 'P0001';
  end if;

  select * into f from folios where id = p.folio_id for update;
  if f.id is null then
    raise exception 'Folio not found for payment' using errcode = 'P0002';
  end if;

  v_balance := coalesce(f.balance, 0) - p.amount;

  update payments set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p.id;
  update folios
     set balance = v_balance,
         status  = case when v_balance <= 0 then 'settled' else 'open' end
   where id = f.id;
  update reservations
     set balance = (select coalesce(sum(balance), 0) from folios where reservation_id = f.reservation_id)
   where id = f.reservation_id;

  return json_build_object('payment_id', p.id, 'status', 'confirmed', 'changed', true, 'folio_balance', v_balance);
end $$;

-- 5. Only the functions write payments ---------------------------------------------------------------------------
alter table public.payments enable row level security;
revoke insert, update, delete, truncate on public.payments from anon, authenticated;
grant select on public.payments to authenticated;

do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
              where schemaname = 'public' and tablename = 'payments' and cmd <> 'SELECT' loop
    execute format('drop policy %I on public.payments', pol.policyname);
  end loop;
end $$;

revoke execute on function public.record_bank_transfer(uuid, numeric, text, date, uuid, text) from public, anon;
grant  execute on function public.record_bank_transfer(uuid, numeric, text, date, uuid, text) to authenticated;
revoke execute on function public.confirm_payment(uuid) from public, anon;
grant  execute on function public.confirm_payment(uuid) to authenticated;

commit;
