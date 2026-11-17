-- Atomic front-desk and payment commands for Megalos Charis Inn HMS
-- Replaces multi-step browser writes with one transaction each. Requires security_hardening.sql
-- (uses public.has_staff_role). Safe to re-run.
--
-- Every function:
--   * checks the caller's staff role itself (SECURITY DEFINER, fixed search_path)
--   * locks the rows it changes (FOR UPDATE) so two clicks / two users can't double-apply
--   * validates the current status and is idempotent (repeating a finished action is a no-op)
--   * raises an error instead of silently changing nothing

-- 1. Check-in: reservation confirmed -> checked_in, unit -> occupied, folio guaranteed --------
create or replace function public.check_in_reservation(p_reservation_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can check guests in' using errcode = '42501';
  end if;

  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then
    raise exception 'Reservation not found' using errcode = 'P0002';
  end if;
  if r.status = 'checked_in' then
    return json_build_object('reservation_id', r.id, 'status', r.status, 'changed', false);
  end if;
  if r.status <> 'confirmed' then
    raise exception 'Only confirmed reservations can be checked in (current status: %)', r.status
      using errcode = '22023';
  end if;

  perform 1 from units where id = r.unit_id for update;
  if exists (
    select 1 from reservations o
    where o.unit_id = r.unit_id and o.status = 'checked_in' and o.id <> r.id
  ) then
    raise exception 'Unit is still occupied by another checked-in guest' using errcode = '23P01';
  end if;

  update reservations set status = 'checked_in' where id = r.id;
  update units set status = 'occupied' where id = r.unit_id;

  -- Night audit only charges reservations that have a folio
  if not exists (select 1 from folios where reservation_id = r.id) then
    insert into folios (reservation_id, balance, status)
      values (r.id, coalesce(r.balance, 0), 'open');
  end if;

  return json_build_object('reservation_id', r.id, 'status', 'checked_in', 'changed', true);
end $$;

-- 2. Checkout: checked_in -> checked_out, unit -> dirty, one checkout cleaning task ----------
create or replace function public.checkout_reservation(p_reservation_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  v_task_created boolean := false;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can check guests out' using errcode = '42501';
  end if;

  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then
    raise exception 'Reservation not found' using errcode = 'P0002';
  end if;
  if r.status = 'checked_out' then
    return json_build_object('reservation_id', r.id, 'status', r.status, 'changed', false, 'task_created', false);
  end if;
  if r.status <> 'checked_in' then
    raise exception 'Only checked-in reservations can be checked out (current status: %)', r.status
      using errcode = '22023';
  end if;

  update reservations set status = 'checked_out' where id = r.id;
  update units set status = 'dirty' where id = r.unit_id;

  if not exists (
    select 1 from housekeeping_tasks
    where unit_id = r.unit_id and type = 'checkout' and status not in ('ready', 'cancelled')
  ) then
    insert into housekeeping_tasks (property_id, unit_id, type, status, priority)
      values (r.property_id, r.unit_id, 'checkout', 'unassigned', true);
    v_task_created := true;
  end if;

  return json_build_object(
    'reservation_id', r.id, 'status', 'checked_out', 'changed', true,
    'task_created', v_task_created,
    'outstanding_balance', coalesce((select sum(balance) from folios where reservation_id = r.id), 0)
  );
end $$;

-- 3. Payment confirmation: pending -> confirmed, folio + reservation balances updated ----------
--    Applies each payment exactly once. Overpayments leave a negative (credit) balance
--    instead of being silently discarded.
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
  if p.amount is null or p.amount <= 0 then
    raise exception 'Payment amount must be positive' using errcode = '22023';
  end if;

  select * into f from folios where id = p.folio_id for update;
  if f.id is null then
    raise exception 'Folio not found for payment' using errcode = 'P0002';
  end if;

  v_balance := coalesce(f.balance, 0) - p.amount;

  update payments set status = 'confirmed' where id = p.id;
  update folios
     set balance = v_balance,
         status  = case when v_balance <= 0 then 'settled' else 'open' end
   where id = f.id;
  update reservations
     set balance = (select coalesce(sum(balance), 0) from folios where reservation_id = f.reservation_id)
   where id = f.reservation_id;

  return json_build_object('payment_id', p.id, 'status', 'confirmed', 'changed', true, 'folio_balance', v_balance);
end $$;

-- Only signed-in users may call these (the role checks above do the rest)
revoke execute on function public.check_in_reservation(uuid) from public, anon;
revoke execute on function public.checkout_reservation(uuid) from public, anon;
revoke execute on function public.confirm_payment(uuid)      from public, anon;
grant  execute on function public.check_in_reservation(uuid) to authenticated;
grant  execute on function public.checkout_reservation(uuid) to authenticated;
grant  execute on function public.confirm_payment(uuid)      to authenticated;
