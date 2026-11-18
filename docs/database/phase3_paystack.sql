-- NOT APPLIED. Phase 3: Paystack (MoMo and card). The inn is cashless: MoMo (MTN, Telecel, AirtelTigo) and card are
-- paid through Paystack. Staff START a payment; only Paystack's verified word (through the webhook function, running with
-- the service role) can MARK it paid. No person, and no browser, can confirm a Paystack payment.
--
-- Requires, applied before this one and in this order: phase3_lockdown_partA, phase3_night_audit, phase3_bank_transfer,
-- phase3_rooms, phase3_deposits. One transaction. Safe to re-run. No money moves here and no key is stored here.
--
-- What it does
--   1. payments gets: paystack_id, channel (mobile_money / card ...), failure_reason, via_paystack.
--      A Paystack reference is unique.
--   2. paystack_start_payment(...): owner, manager, reception or finance. Checks the amount, records a PENDING payment
--      with a fresh reference (MCI-PS-XXXXXXXXXXXX), returns what the Edge Function needs. A double tap (same request
--      id) gives back the same payment. The bill does not move.
--   3. paystack_mark_paid(...): service role ONLY. Finds the pending payment by reference, checks the amount (pesewas)
--      and currency match exactly, then confirms it and lowers the folio and booking balance the same way
--      confirm_payment does. confirmed_by stays empty (the system, not a person). A repeat does nothing.
--      The deposits trigger on payments marks a deposit paid and confirms the booking by itself.
--   4. paystack_mark_failed(...): service role ONLY. Pending -> failed, with a short reason.
--   5. confirm_payment: now refuses Paystack payments, so a staff member can never confirm one by hand.
--
-- Pending payments older than 30 minutes no longer count as "waiting" when working out what is still owed, so an
-- abandoned MoMo prompt never blocks the next try. A late success for one of them is still accepted.

begin;

-- 1. Columns ------------------------------------------------------------------------------------------------------
alter table public.payments add column if not exists paystack_id    text;
alter table public.payments add column if not exists channel        text;
alter table public.payments add column if not exists failure_reason text;
alter table public.payments add column if not exists via_paystack   boolean not null default false;

create unique index if not exists payments_paystack_reference_key
  on public.payments (lower(btrim(reference))) where via_paystack;

-- 2. Start a payment ------------------------------------------------------------------------------------------------
create or replace function public.paystack_start_payment(
  p_reservation_id uuid,
  p_amount         numeric,
  p_method         text,
  p_purpose        text,
  p_request_id     uuid
) returns json
language plpgsql security definer set search_path = public as $$
declare
  r         public.reservations;
  f         public.folios;
  g         public.guests;
  pay       public.payments;
  v_ref     text;
  v_waiting numeric;
  v_owed    numeric;
begin
  if not public.has_staff_role(array['owner','manager','reception','finance']::public.staff_role[]) then
    raise exception 'Only reception, finance, managers and owners can take a payment' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'A request id is needed so a double tap records once' using errcode = 'P0001';
  end if;
  if p_method not in ('momo', 'card') then
    raise exception 'Choose MoMo or card' using errcode = 'P0001';
  end if;
  if p_purpose not in ('bill', 'deposit') then
    raise exception 'Choose bill or deposit' using errcode = 'P0001';
  end if;

  -- The same request again (double tap, retry): hand back the same payment, change nothing.
  select * into pay from public.payments where request_id = p_request_id;
  if found then
    if pay.recorded_by is distinct from auth.uid() or not pay.via_paystack then
      raise exception 'That request belongs to someone else' using errcode = '42501';
    end if;
    select * into f from public.folios where id = pay.folio_id;
    select * into r from public.reservations where id = f.reservation_id;
    select * into g from public.guests where id = r.guest_id;
    return json_build_object('payment_id', pay.id, 'reference', pay.reference, 'receipt_no', pay.receipt_no,
      'amount', pay.amount, 'amount_pesewas', round(pay.amount * 100)::bigint, 'currency', 'GHS',
      'status', pay.status, 'method', pay.method, 'reservation_id', r.id, 'guest_name', g.full_name,
      'guest_email', g.email, 'guest_phone', g.phone, 'changed', false);
  end if;

  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'The amount must be more than zero, with at most two decimals' using errcode = 'P0001';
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

  -- Payments still waiting for the guest (started in the last 30 minutes)
  select coalesce(sum(amount), 0) into v_waiting
    from public.payments
   where folio_id = f.id and status = 'pending' and created_at > now() - interval '30 minutes';

  if p_purpose = 'deposit' then
    if r.deposit_status is distinct from 'waiting' or r.deposit_due is null then
      raise exception 'This booking is not waiting for a deposit' using errcode = 'P0001';
    end if;
    if p_amount <> r.deposit_due then
      raise exception 'The deposit is GH₵ %. Ask for exactly that.', r.deposit_due using errcode = 'P0001';
    end if;
  else
    v_owed := coalesce(f.balance, 0) - v_waiting;
    if p_amount > v_owed then
      raise exception 'That is more than the booking still owes (GH₵ % after payments already waiting)',
        greatest(v_owed, 0) using errcode = 'P0001';
    end if;
  end if;

  v_ref := 'MCI-PS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  insert into public.payments (folio_id, amount, method, status, reference, recorded_by, request_id, via_paystack)
  values (f.id, p_amount, p_method, 'pending', v_ref, auth.uid(), p_request_id, true)
  returning * into pay;
  -- the audit_row trigger on payments writes the audit entry for this insert

  select * into g from public.guests where id = r.guest_id;
  return json_build_object('payment_id', pay.id, 'reference', pay.reference, 'receipt_no', pay.receipt_no,
    'amount', pay.amount, 'amount_pesewas', round(pay.amount * 100)::bigint, 'currency', 'GHS',
    'status', pay.status, 'method', pay.method, 'reservation_id', r.id, 'guest_name', g.full_name,
    'guest_email', g.email, 'guest_phone', g.phone, 'changed', true);
end $$;

-- 3. Mark paid: the webhook only (service role) ---------------------------------------------------------------------
create or replace function public.paystack_mark_paid(
  p_reference       text,
  p_amount_pesewas  bigint,
  p_currency        text,
  p_paystack_id     text,
  p_channel         text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  p         public.payments;
  f         public.folios;
  v_balance numeric;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can mark a Paystack payment paid' using errcode = '42501';
  end if;

  select * into p from public.payments
   where via_paystack and lower(btrim(reference)) = lower(btrim(coalesce(p_reference, ''))) for update;
  if p.id is null then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;

  if p.status = 'confirmed' then
    select balance into v_balance from public.folios where id = p.folio_id;
    return json_build_object('ok', true, 'payment_id', p.id, 'status', 'confirmed', 'changed', false, 'folio_balance', v_balance);
  end if;

  -- The money must match what we asked for, to the pesewa, in cedis. Otherwise nothing changes (and we leave a trace).
  if p_amount_pesewas is distinct from round(p.amount * 100)::bigint or upper(coalesce(p_currency, '')) <> 'GHS' then
    insert into public.audit_log (actor_id, actor_name, action, table_name, row_id, old_data, new_data)
    values (null, 'Paystack', 'update', 'payments', p.id::text, null,
            jsonb_build_object('event', 'paystack_mismatch_refused', 'reference', p.reference,
                               'expected_pesewas', round(p.amount * 100)::bigint, 'got_pesewas', p_amount_pesewas,
                               'got_currency', p_currency));
    return json_build_object('ok', false, 'payment_id', p.id, 'status', p.status, 'changed', false,
                             'reason', 'amount_or_currency_mismatch');
  end if;

  select * into f from public.folios where id = p.folio_id for update;
  if f.id is null then
    raise exception 'Folio not found for payment' using errcode = 'P0002';
  end if;

  v_balance := coalesce(f.balance, 0) - p.amount;

  update public.payments
     set status = 'confirmed', confirmed_at = now(), confirmed_by = null,
         paystack_id = nullif(btrim(coalesce(p_paystack_id, '')), ''),
         channel = left(nullif(btrim(coalesce(p_channel, '')), ''), 40),
         failure_reason = null
   where id = p.id;
  update public.folios
     set balance = v_balance, status = case when v_balance <= 0 then 'settled' else 'open' end
   where id = f.id;
  update public.reservations
     set balance = (select coalesce(sum(balance), 0) from public.folios where reservation_id = f.reservation_id)
   where id = f.reservation_id;
  -- the deposits trigger on payments sees the status change and marks a covered deposit paid

  return json_build_object('ok', true, 'payment_id', p.id, 'status', 'confirmed', 'changed', true, 'folio_balance', v_balance);
end $$;

-- 4. Mark failed: the webhook only (service role) --------------------------------------------------------------------
create or replace function public.paystack_mark_failed(p_reference text, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  p public.payments;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can mark a Paystack payment failed' using errcode = '42501';
  end if;

  select * into p from public.payments
   where via_paystack and lower(btrim(reference)) = lower(btrim(coalesce(p_reference, ''))) for update;
  if p.id is null then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if p.status <> 'pending' then
    return json_build_object('ok', true, 'payment_id', p.id, 'status', p.status, 'changed', false);
  end if;

  update public.payments
     set status = 'failed', failure_reason = left(coalesce(nullif(btrim(p_reason), ''), 'The payment did not go through'), 200)
   where id = p.id;
  return json_build_object('ok', true, 'payment_id', p.id, 'status', 'failed', 'changed', true);
end $$;

-- 5. Staff can never confirm a Paystack payment by hand ------------------------------------------------------------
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
  if p.via_paystack then
    raise exception 'MoMo and card payments confirm themselves when Paystack says the guest has paid' using errcode = 'P0001';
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

-- 6. Who can call what -----------------------------------------------------------------------------------------------
revoke execute on function public.paystack_start_payment(uuid, numeric, text, text, uuid) from public, anon;
grant  execute on function public.paystack_start_payment(uuid, numeric, text, text, uuid) to authenticated;

revoke execute on function public.paystack_mark_paid(text, bigint, text, text, text) from public, anon, authenticated;
grant  execute on function public.paystack_mark_paid(text, bigint, text, text, text) to service_role;
revoke execute on function public.paystack_mark_failed(text, text) from public, anon, authenticated;
grant  execute on function public.paystack_mark_failed(text, text) to service_role;

revoke execute on function public.confirm_payment(uuid) from public, anon;
grant  execute on function public.confirm_payment(uuid) to authenticated;

commit;
