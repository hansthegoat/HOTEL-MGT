-- Checkout with an outstanding balance requires an explicit, recorded reason.
-- Requires front_desk_and_payments.sql. Safe to re-run.
--
-- Policy: checkout is never hard-blocked (the guest leaves either way and the room must be
-- released to housekeeping), but if the folios still owe money the caller must give a reason.
-- The folio stays open so the balance appears under Finance → Outstanding.

begin;

-- 1. Record who checked the guest out and why a balance was left open
alter table public.reservations
  add column if not exists checked_out_at          timestamptz,
  add column if not exists checked_out_by          uuid references public.staff (id) on delete set null,
  add column if not exists checkout_balance        numeric,
  add column if not exists checkout_balance_reason text,
  add column if not exists checkout_balance_note   text;

alter table public.reservations drop constraint if exists reservations_checkout_balance_reason_check;
alter table public.reservations add constraint reservations_checkout_balance_reason_check
  check (checkout_balance_reason is null
         or checkout_balance_reason in ('pay_later', 'transfer_pending', 'disputed', 'other'));

-- 2. Replace the one-argument version (an overload would make RPC calls ambiguous)
drop function if exists public.checkout_reservation(uuid);

create or replace function public.checkout_reservation(
  p_reservation_id uuid,
  p_balance_reason text default null,
  p_balance_note   text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.reservations;
  v_owed numeric;
  v_reason text := nullif(trim(coalesce(p_balance_reason, '')), '');
  v_note   text := nullif(trim(coalesce(p_balance_note, '')), '');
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
    return json_build_object('reservation_id', r.id, 'status', r.status, 'changed', false,
                             'task_created', false, 'outstanding_balance', coalesce(r.checkout_balance, 0));
  end if;
  if r.status <> 'checked_in' then
    raise exception 'Only checked-in reservations can be checked out (current status: %)', r.status
      using errcode = '22023';
  end if;

  -- Folios are the source of truth for money owed (lock them so a payment can't race this)
  perform 1 from folios where reservation_id = r.id for update;
  select coalesce(sum(balance), 0) into v_owed from folios where reservation_id = r.id;

  if v_owed > 0 then
    if v_reason is null then
      -- Custom SQLSTATE so the app can open the reason dialog
      raise exception 'Guest still owes %. A reason is required to check out with a balance.', v_owed
        using errcode = 'HMS01', hint = v_owed::text;
    end if;
    if v_reason not in ('pay_later', 'transfer_pending', 'disputed', 'other') then
      raise exception 'Unknown balance reason: %', v_reason using errcode = '22023';
    end if;
    if v_reason = 'other' and (v_note is null or char_length(v_note) < 5) then
      raise exception 'Describe the reason (at least 5 characters) when choosing Other' using errcode = '22023';
    end if;
  else
    v_reason := null;
    v_note := null;
  end if;

  update reservations
     set status                  = 'checked_out',
         checked_out_at          = now(),
         checked_out_by          = auth.uid(),
         checkout_balance        = greatest(v_owed, 0),
         checkout_balance_reason = v_reason,
         checkout_balance_note   = v_note
   where id = r.id;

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
    'task_created', v_task_created, 'outstanding_balance', greatest(v_owed, 0),
    'balance_reason', v_reason
  );
end $$;

revoke execute on function public.checkout_reservation(uuid, text, text) from public, anon;
grant  execute on function public.checkout_reservation(uuid, text, text) to authenticated;

commit;
