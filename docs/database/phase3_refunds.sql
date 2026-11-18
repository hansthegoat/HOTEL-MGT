-- NOT APPLIED. Phase 3: refunds with a second person's approval. The owner approves before this runs.
-- Rules (PRODUCT.md): a deposit is refunded when the booking was cancelled 48 hours or more before arrival; every refund
-- needs a second person's approval; the person who takes money cannot approve their own refund. The inn is cashless:
-- Paystack (MoMo, card) refunds go back through Paystack; bank-transfer (company) refunds are paid by Finance from the
-- bank and recorded here.
--
-- Run AFTER: phase3_lockdown_partA, phase3_night_audit, phase3_bank_transfer, phase3_rooms, phase3_deposits, phase3_paystack.
-- One transaction. Safe to re-run. No money moves in this script and no Paystack key is stored here.
--
-- WHAT IT DOES
--   1. refunds table: one row per refund (payment_id = the ORIGINAL payment). Read: owner, manager, finance (aal2), and
--      the person who requested it (so reception can see how their request went). Nobody writes it directly; the
--      functions below do. Every change goes to the audit log (audit_row trigger).
--   2. request_refund(payment, amount, kind, reason, request_id)
--        Who: owner, manager, finance, and reception ONLY for kind 'deposit' (a front desk cancellation is where a
--        deposit refund starts, and reception cannot approve anything, so asking is safe).
--        Rules: payment is confirmed; reason required; amount > 0 with at most two decimals; amount <= payment amount
--        minus refunds already approved / sent / completed for it; a 'deposit' refund needs the booking to be
--        'refund_due'. A double tap (same request id) returns the same refund. Only one live deposit refund per booking.
--   3. Trigger on reservations: when deposit_status becomes 'refund_due' a 'requested' deposit refund is created at once
--      (requested_by = the person who cancelled, or empty for the system when the money arrived after the hold was
--      released), so the money cannot be forgotten and nobody has to remember to ask. Approval is still a second person.
--   4. decide_refund(refund, approve, note): owner or manager (two-step session) ONLY. Never the person who requested it,
--      never the person who recorded the original payment. A refund over refund_owner_limit() (GH 1,000) needs the OWNER.
--      A note is required to reject. Approving does not move money.
--   5. refund_begin_send(refund): owner or manager. Claims an approved Paystack refund so two taps cannot send it twice and
--      hands the Edge Function what Paystack needs. refund_send_rejected(...) (service role) releases the claim.
--   6. refund_mark_sent / refund_mark_completed / refund_mark_failed / refund_lookup: SERVICE ROLE ONLY (the Edge
--      Function and the webhook). Completion checks the amount to the pesewa.
--   7. record_bank_refund_paid(refund, bank_reference): finance, owner or manager, never the approver. For bank-transfer
--      payments only. Completes the refund.
--   8. On completion (either way): the folio balance goes UP by the refund (the exact reverse of the payment, the same way
--      confirm_payment lowers it), folio and booking balances are kept in step, and a deposit refund sets the booking's
--      deposit_status to 'refunded' with a booking history entry. The original payment row is never changed.
--
-- Not verified here (see the Edge Function notes): Paystack's refund API and webhook field names.

begin;

-- 0. Booking history gets one new event ---------------------------------------------------------------------------
alter table public.reservation_events drop constraint if exists reservation_events_event_check;
alter table public.reservation_events add constraint reservation_events_event_check
  check (event in ('created', 'cancelled', 'no_show', 'changed', 'deposit_paid', 'hold_released', 'deposit_refund_due', 'deposit_refunded'));

-- 1. The table ------------------------------------------------------------------------------------------------------
create table if not exists public.refunds (
  id                 uuid primary key default gen_random_uuid(),
  payment_id         uuid not null references public.payments (id),
  reservation_id     uuid not null references public.reservations (id),
  amount             numeric not null check (amount > 0 and amount = round(amount, 2)),
  kind               text not null check (kind in ('deposit', 'overpayment', 'goodwill', 'other')),
  reason             text not null check (char_length(btrim(reason)) >= 3 and char_length(reason) <= 300),
  route              text not null check (route in ('paystack', 'bank')),
  status             text not null default 'requested'
                       check (status in ('requested', 'approved', 'rejected', 'sent', 'failed', 'completed')),
  requested_by       uuid,                -- empty = the system (a deposit that arrived after the hold was released)
  requested_by_name  text,
  approved_by        uuid,                -- whoever decided, approve or reject
  decided_at         timestamptz,
  decision_note      text,
  paystack_refund_id text,
  bank_reference     text,
  paid_by            uuid,                -- who recorded the bank refund as paid
  send_started_at    timestamptz,
  failure_reason     text,
  request_id         uuid,
  sent_at            timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create unique index if not exists refunds_request_id_key on public.refunds (request_id) where request_id is not null;
create unique index if not exists refunds_bank_reference_key
  on public.refunds (lower(btrim(bank_reference))) where bank_reference is not null;
create unique index if not exists refunds_paystack_refund_key on public.refunds (paystack_refund_id) where paystack_refund_id is not null;
-- one live deposit refund per booking (a rejected or failed one can be asked for again)
create unique index if not exists refunds_one_live_deposit_key
  on public.refunds (reservation_id) where kind = 'deposit' and status not in ('rejected', 'failed');
create index if not exists refunds_status_idx on public.refunds (status, created_at);
create index if not exists refunds_payment_idx on public.refunds (payment_id);

create or replace function public.refunds_touch() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists refunds_touch on public.refunds;
create trigger refunds_touch before update on public.refunds for each row execute function public.refunds_touch();

drop trigger if exists audit_row on public.refunds;
create trigger audit_row after insert or update or delete on public.refunds
  for each row execute function public.audit_row();

alter table public.refunds enable row level security;
revoke all on public.refunds from anon, authenticated;
grant select on public.refunds to authenticated;
grant all on public.refunds to service_role;
drop policy if exists "Owner, manager and finance read refunds" on public.refunds;
create policy "Owner, manager and finance read refunds" on public.refunds
  for select to authenticated
  using (public.has_staff_role(array['owner','manager','finance']::public.staff_role[]) or requested_by = auth.uid());
-- No insert / update / delete policy: only the functions below write.

-- 2. The owner's limit ----------------------------------------------------------------------------------------------
-- A refund ABOVE this amount needs the owner. GH 1,000 is a default the owner has not confirmed. To change it, re-run
-- this function with the new number (create or replace); nothing else needs to change.
create or replace function public.refund_owner_limit() returns numeric
language sql immutable as $$ select 1000::numeric $$;

-- 3. How much of a payment can still be refunded --------------------------------------------------------------------
create or replace function public.refund_room_left(p_payment_id uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select p.amount - coalesce((select sum(r.amount) from public.refunds r
                               where r.payment_id = p.id and r.status in ('approved', 'sent', 'completed')), 0)
    from public.payments p where p.id = p_payment_id
$$;

-- 4. Request a refund ------------------------------------------------------------------------------------------------
create or replace function public.request_refund(
  p_payment_id uuid,
  p_amount     numeric,
  p_kind       text,
  p_reason     text,
  p_request_id uuid
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_uid    uuid := auth.uid();
  v_name   text;
  p        public.payments;
  f        public.folios;
  r        public.reservations;
  x        public.refunds;
  v_left   numeric;
begin
  if not public.has_staff_role(array['owner','manager','finance','reception']::public.staff_role[]) then
    raise exception 'Only the front desk, finance, managers and owners can ask for a refund' using errcode = '42501';
  end if;
  if p_kind not in ('deposit', 'overpayment', 'goodwill', 'other') then
    raise exception 'Choose what the refund is for' using errcode = 'P0001';
  end if;
  if p_kind <> 'deposit' and not public.has_staff_role(array['owner','manager','finance']::public.staff_role[]) then
    raise exception 'The front desk can ask for a deposit refund only. Ask a manager for other refunds.' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'A request id is needed so a double tap records once' using errcode = 'P0001';
  end if;

  -- The same request again: hand back what was recorded, change nothing.
  select * into x from public.refunds where request_id = p_request_id;
  if found then
    if x.requested_by is distinct from v_uid then
      raise exception 'That request belongs to someone else' using errcode = '42501';
    end if;
    return json_build_object('refund_id', x.id, 'status', x.status, 'amount', x.amount, 'changed', false);
  end if;

  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'The amount must be more than zero, with at most two decimals' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Say why the money is going back (at least 3 characters)' using errcode = 'P0001';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'The reason is too long (300 characters at most)' using errcode = 'P0001';
  end if;

  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if p.status <> 'confirmed' then
    raise exception 'Only a payment that was received can be refunded' using errcode = 'P0001';
  end if;
  select * into f from public.folios where id = p.folio_id;
  select * into r from public.reservations where id = f.reservation_id for update;

  if p_kind = 'deposit' and r.deposit_status is distinct from 'refund_due' then
    raise exception 'This booking''s deposit is not due back' using errcode = 'P0001';
  end if;

  v_left := public.refund_room_left(p.id);
  if p_amount > v_left then
    raise exception 'That is more than can still be refunded on this payment (GH₵ %)', greatest(v_left, 0) using errcode = 'P0001';
  end if;

  if exists (select 1 from public.refunds
              where payment_id = p.id and status = 'requested' and kind = p_kind and amount = p_amount) then
    raise exception 'A refund like this is already waiting for approval' using errcode = 'P0001';
  end if;

  select full_name into v_name from public.staff where id = v_uid;
  begin
    insert into public.refunds (payment_id, reservation_id, amount, kind, reason, route, requested_by, requested_by_name, request_id)
    values (p.id, r.id, p_amount, p_kind, v_reason,
            case when p.via_paystack then 'paystack' else 'bank' end, v_uid, v_name, p_request_id)
    returning * into x;
  exception when unique_violation then
    raise exception 'A refund for this deposit is already open' using errcode = 'P0001';
  end;

  return json_build_object('refund_id', x.id, 'status', x.status, 'amount', x.amount, 'changed', true);
end $$;

-- 5. A deposit that becomes due back asks for its own refund ----------------------------------------------------------
create or replace function public.refund_on_deposit_due() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p      public.payments;
  v_amt  numeric;
  v_name text;
  v_by   uuid;
begin
  if new.deposit_status is distinct from 'refund_due' then return new; end if;
  if tg_op = 'UPDATE' and old.deposit_status is not distinct from 'refund_due' then return new; end if;
  if exists (select 1 from public.refunds where reservation_id = new.id and kind = 'deposit' and status not in ('rejected', 'failed')) then
    return new;
  end if;

  -- The deposit payment: the earliest received payment on this booking.
  select pay.* into p
    from public.payments pay join public.folios fo on fo.id = pay.folio_id
   where fo.reservation_id = new.id and pay.status = 'confirmed'
   order by pay.confirmed_at nulls last, pay.created_at limit 1;
  if p.id is null then return new; end if;

  v_amt := least(coalesce(new.deposit_due, p.amount), public.refund_room_left(p.id));
  if v_amt is null or v_amt <= 0 then return new; end if;

  v_by := coalesce(new.cancelled_by, auth.uid());
  select full_name into v_name from public.staff where id = v_by;
  insert into public.refunds (payment_id, reservation_id, amount, kind, reason, route, requested_by, requested_by_name)
  values (p.id, new.id, v_amt, 'deposit',
          coalesce(nullif(btrim(new.cancel_reason), ''), 'Cancelled 48 hours or more before arrival'),
          case when p.via_paystack then 'paystack' else 'bank' end, v_by, coalesce(v_name, 'System'));
  return new;
end $$;

drop trigger if exists reservations_refund_due on public.reservations;
create trigger reservations_refund_due after insert or update of deposit_status on public.reservations
  for each row execute function public.refund_on_deposit_due();

-- 6. Decide: approve or reject ------------------------------------------------------------------------------------------
create or replace function public.decide_refund(p_refund_id uuid, p_approve boolean, p_note text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  x      public.refunds;
  p      public.payments;
  v_left numeric;
begin
  if p_approve is null then
    raise exception 'Choose approve or reject' using errcode = 'P0001';
  end if;
  -- owner and manager need the two-step session; has_staff_role checks it
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only the owner or a manager can approve or reject a refund' using errcode = '42501';
  end if;

  select * into x from public.refunds where id = p_refund_id for update;
  if x.id is null then
    raise exception 'Refund not found' using errcode = 'P0002';
  end if;

  -- Deciding again the same way changes nothing; the other way is refused.
  if x.status <> 'requested' then
    if x.status = 'rejected' and not p_approve then
      return json_build_object('refund_id', x.id, 'status', x.status, 'changed', false);
    end if;
    if x.status <> 'rejected' and p_approve then
      return json_build_object('refund_id', x.id, 'status', x.status, 'changed', false);
    end if;
    raise exception 'This refund has already been decided (%)', x.status using errcode = 'P0001';
  end if;

  if x.requested_by is not null and x.requested_by = v_uid then
    raise exception 'You asked for this refund, so someone else has to decide it' using errcode = 'P0001';
  end if;
  select * into p from public.payments where id = x.payment_id for update;
  if p.recorded_by is not null and p.recorded_by = v_uid then
    raise exception 'You took this payment, so someone else has to decide its refund' using errcode = 'P0001';
  end if;

  if not p_approve then
    if v_note is null or char_length(v_note) < 3 then
      raise exception 'Say why you are turning this refund down' using errcode = 'P0001';
    end if;
    update public.refunds set status = 'rejected', approved_by = v_uid, decided_at = now(), decision_note = v_note
     where id = x.id;
    return json_build_object('refund_id', x.id, 'status', 'rejected', 'changed', true);
  end if;

  if x.amount > public.refund_owner_limit() and not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Refunds over GH₵ % need the owner to approve', public.refund_owner_limit() using errcode = 'P0001';
  end if;

  -- the room left on the payment may have shrunk since it was asked for
  v_left := public.refund_room_left(p.id);
  if x.amount > v_left then
    raise exception 'That is more than can still be refunded on this payment (GH₵ %)', greatest(v_left, 0) using errcode = 'P0001';
  end if;

  update public.refunds set status = 'approved', approved_by = v_uid, decided_at = now(), decision_note = v_note
   where id = x.id;
  return json_build_object('refund_id', x.id, 'status', 'approved', 'changed', true, 'route', x.route);
end $$;

-- 7. Paystack: claim the send (owner or manager) --------------------------------------------------------------------------
create or replace function public.refund_begin_send(p_refund_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  x public.refunds;
  p public.payments;
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only the owner or a manager can send a refund' using errcode = '42501';
  end if;
  select * into x from public.refunds where id = p_refund_id for update;
  if x.id is null then
    raise exception 'Refund not found' using errcode = 'P0002';
  end if;
  if x.route <> 'paystack' then
    raise exception 'This payment did not come through Paystack. Finance pays it from the bank and records it.' using errcode = 'P0001';
  end if;
  if x.status = 'sent' or x.status = 'completed' then
    return json_build_object('refund_id', x.id, 'status', x.status, 'already', true);
  end if;
  if x.status <> 'approved' then
    raise exception 'Only an approved refund can be sent (this one is %)', x.status using errcode = 'P0001';
  end if;
  if x.send_started_at is not null and x.send_started_at > now() - interval '10 minutes' then
    raise exception 'This refund is already being sent. Wait a few minutes.' using errcode = 'P0001';
  end if;
  select * into p from public.payments where id = x.payment_id;

  update public.refunds set send_started_at = now(), failure_reason = null where id = x.id;
  return json_build_object('refund_id', x.id, 'status', 'approved', 'already', false,
    'amount_pesewas', round(x.amount * 100)::bigint, 'currency', 'GHS',
    'transaction', coalesce(nullif(p.paystack_id, ''), p.reference), 'payment_reference', p.reference,
    'reason', x.reason);
end $$;

create or replace function public.refund_send_rejected(p_refund_id uuid, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can do this' using errcode = '42501';
  end if;
  update public.refunds set send_started_at = null, failure_reason = left(coalesce(nullif(btrim(p_reason), ''), 'Paystack would not take the refund'), 200)
   where id = p_refund_id and status = 'approved';
  return json_build_object('ok', true);
end $$;

-- 8. Service role: sent, completed, failed, lookup ---------------------------------------------------------------------------
create or replace function public.refund_mark_sent(p_refund_id uuid, p_paystack_refund_id text)
returns json
language plpgsql security definer set search_path = public as $$
declare x public.refunds;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can mark a refund sent' using errcode = '42501';
  end if;
  select * into x from public.refunds where id = p_refund_id for update;
  if x.id is null then raise exception 'Refund not found' using errcode = 'P0002'; end if;
  if x.status <> 'approved' then
    return json_build_object('ok', true, 'refund_id', x.id, 'status', x.status, 'changed', false);
  end if;
  update public.refunds
     set status = 'sent', sent_at = now(), send_started_at = null,
         paystack_refund_id = coalesce(nullif(btrim(coalesce(p_paystack_refund_id, '')), ''), paystack_refund_id)
   where id = x.id;
  return json_build_object('ok', true, 'refund_id', x.id, 'status', 'sent', 'changed', true);
end $$;

-- The shared posting step: the money has gone back, so the bill moves the other way from a payment.
create or replace function public.refund_post_completion(x public.refunds) returns void
language plpgsql security definer set search_path = public as $$
declare
  f         public.folios;
  p         public.payments;
  r         public.reservations;
  v_balance numeric;
begin
  select * into p from public.payments where id = x.payment_id;
  select * into f from public.folios where id = p.folio_id for update;
  v_balance := coalesce(f.balance, 0) + x.amount;
  update public.folios set balance = v_balance, status = case when v_balance <= 0 then 'settled' else 'open' end where id = f.id;
  update public.reservations
     set balance = (select coalesce(sum(balance), 0) from public.folios where reservation_id = f.reservation_id)
   where id = f.reservation_id;

  if x.kind = 'deposit' then
    select * into r from public.reservations where id = f.reservation_id for update;
    if r.deposit_status = 'refund_due' then
      update public.reservations set deposit_status = 'refunded' where id = r.id;
      insert into public.reservation_events (reservation_id, event, reason, actor_id, actor_name, details)
      values (r.id, 'deposit_refunded', 'Deposit given back to the guest', auth.uid(),
              coalesce((select full_name from public.staff where id = auth.uid()), 'System'),
              jsonb_build_object('refund_id', x.id, 'amount', x.amount, 'route', x.route));
    end if;
  end if;
end $$;
revoke execute on function public.refund_post_completion(public.refunds) from public, anon, authenticated;

create or replace function public.refund_mark_completed(p_refund_id uuid, p_amount_pesewas bigint default null)
returns json
language plpgsql security definer set search_path = public as $$
declare x public.refunds;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can mark a refund done' using errcode = '42501';
  end if;
  select * into x from public.refunds where id = p_refund_id for update;
  if x.id is null then raise exception 'Refund not found' using errcode = 'P0002'; end if;
  if x.status = 'completed' then
    return json_build_object('ok', true, 'refund_id', x.id, 'status', x.status, 'changed', false);
  end if;
  -- It can finish before our own "sent" note landed, so approved counts too. Anything else is not ours to finish.
  if x.status not in ('approved', 'sent') or x.route <> 'paystack' then
    return json_build_object('ok', false, 'refund_id', x.id, 'status', x.status, 'changed', false, 'reason', 'not_in_a_state_to_complete');
  end if;
  if p_amount_pesewas is not null and p_amount_pesewas <> round(x.amount * 100)::bigint then
    insert into public.audit_log (actor_id, actor_name, action, table_name, row_id, old_data, new_data)
    values (null, 'Paystack', 'update', 'refunds', x.id::text, null,
            jsonb_build_object('event', 'refund_mismatch_refused', 'expected_pesewas', round(x.amount * 100)::bigint,
                               'got_pesewas', p_amount_pesewas));
    return json_build_object('ok', false, 'refund_id', x.id, 'status', x.status, 'changed', false, 'reason', 'amount_mismatch');
  end if;

  update public.refunds set status = 'completed', completed_at = now(), send_started_at = null, failure_reason = null where id = x.id;
  perform public.refund_post_completion(x);
  return json_build_object('ok', true, 'refund_id', x.id, 'status', 'completed', 'changed', true);
end $$;

create or replace function public.refund_mark_failed(p_refund_id uuid, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare x public.refunds;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can mark a refund failed' using errcode = '42501';
  end if;
  select * into x from public.refunds where id = p_refund_id for update;
  if x.id is null then raise exception 'Refund not found' using errcode = 'P0002'; end if;
  if x.status not in ('approved', 'sent') then
    return json_build_object('ok', true, 'refund_id', x.id, 'status', x.status, 'changed', false);
  end if;
  update public.refunds
     set status = 'failed', send_started_at = null,
         failure_reason = left(coalesce(nullif(btrim(p_reason), ''), 'Paystack could not send the refund'), 200)
   where id = x.id;
  return json_build_object('ok', true, 'refund_id', x.id, 'status', 'failed', 'changed', true);
end $$;

-- Find our refund from what Paystack's event carries: its refund id, or the original transaction's reference.
create or replace function public.refund_lookup(p_paystack_refund_id text, p_transaction_reference text, p_amount_pesewas bigint)
returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can look up a refund' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_paystack_refund_id, '')), '') is not null then
    select id into v_id from public.refunds where paystack_refund_id = btrim(p_paystack_refund_id);
    if v_id is not null then return v_id; end if;
  end if;
  select x.id into v_id
    from public.refunds x join public.payments p on p.id = x.payment_id
   where x.route = 'paystack' and x.status in ('approved', 'sent')
     and lower(btrim(p.reference)) = lower(btrim(coalesce(p_transaction_reference, '')))
     and (p_amount_pesewas is null or round(x.amount * 100)::bigint = p_amount_pesewas)
   order by x.sent_at nulls last, x.created_at limit 1;
  return v_id;
end $$;

-- 9. Bank-transfer refund: Finance pays from the bank, then records it ----------------------------------------------------------
create or replace function public.record_bank_refund_paid(p_refund_id uuid, p_bank_reference text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_ref text := btrim(coalesce(p_bank_reference, ''));
  x     public.refunds;
begin
  if not public.has_staff_role(array['owner','manager','finance']::public.staff_role[]) then
    raise exception 'Only finance staff, managers and owners can record a bank refund' using errcode = '42501';
  end if;
  select * into x from public.refunds where id = p_refund_id for update;
  if x.id is null then raise exception 'Refund not found' using errcode = 'P0002'; end if;
  if x.route <> 'bank' then
    raise exception 'This payment came through Paystack. Send the refund from the refund page.' using errcode = 'P0001';
  end if;
  if x.status = 'completed' then
    return json_build_object('refund_id', x.id, 'status', x.status, 'changed', false);
  end if;
  if x.status <> 'approved' then
    raise exception 'Only an approved refund can be recorded as paid (this one is %)', x.status using errcode = 'P0001';
  end if;
  if x.approved_by is not null and x.approved_by = v_uid then
    raise exception 'You approved this refund, so someone else has to pay and record it' using errcode = 'P0001';
  end if;
  if v_ref = '' then
    raise exception 'Write the bank reference of the payment you made' using errcode = 'P0001';
  end if;
  if char_length(v_ref) > 60 then
    raise exception 'The bank reference is too long' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.refunds where lower(btrim(bank_reference)) = lower(v_ref)) then
    raise exception 'A refund with this bank reference is already recorded' using errcode = 'P0001';
  end if;

  update public.refunds
     set status = 'completed', bank_reference = v_ref, paid_by = v_uid, completed_at = now()
   where id = x.id;
  perform public.refund_post_completion(x);
  return json_build_object('refund_id', x.id, 'status', 'completed', 'changed', true);
end $$;

-- 10. Who can call what -----------------------------------------------------------------------------------------------------------
revoke execute on function public.request_refund(uuid, numeric, text, text, uuid) from public, anon;
grant  execute on function public.request_refund(uuid, numeric, text, text, uuid) to authenticated;
revoke execute on function public.decide_refund(uuid, boolean, text) from public, anon;
grant  execute on function public.decide_refund(uuid, boolean, text) to authenticated;
revoke execute on function public.refund_begin_send(uuid) from public, anon;
grant  execute on function public.refund_begin_send(uuid) to authenticated;
revoke execute on function public.record_bank_refund_paid(uuid, text) from public, anon;
grant  execute on function public.record_bank_refund_paid(uuid, text) to authenticated;
revoke execute on function public.refund_room_left(uuid) from public, anon;
grant  execute on function public.refund_room_left(uuid) to authenticated;
revoke execute on function public.refund_owner_limit() from public, anon;
grant  execute on function public.refund_owner_limit() to authenticated;
revoke execute on function public.refund_on_deposit_due() from public, anon, authenticated;

revoke execute on function public.refund_send_rejected(uuid, text) from public, anon, authenticated;
grant  execute on function public.refund_send_rejected(uuid, text) to service_role;
revoke execute on function public.refund_mark_sent(uuid, text) from public, anon, authenticated;
grant  execute on function public.refund_mark_sent(uuid, text) to service_role;
revoke execute on function public.refund_mark_completed(uuid, bigint) from public, anon, authenticated;
grant  execute on function public.refund_mark_completed(uuid, bigint) to service_role;
revoke execute on function public.refund_mark_failed(uuid, text) from public, anon, authenticated;
grant  execute on function public.refund_mark_failed(uuid, text) to service_role;
revoke execute on function public.refund_lookup(text, text, bigint) from public, anon, authenticated;
grant  execute on function public.refund_lookup(text, text, bigint) to service_role;

commit;
