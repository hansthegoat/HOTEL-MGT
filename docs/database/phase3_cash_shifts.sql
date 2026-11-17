-- Phase 3: cash shifts with a blind count.  NOT YET APPLIED (dry-run only).
-- Requires security_hardening.sql, phase1_roles_and_audit.sql (audit_row, multi-role has_staff_role),
-- front_desk_and_payments.sql. One transaction. Safe to re-run.
--
-- THE RULE: no money goes missing, and no single person can take money unnoticed.
--   1. A receptionist OPENS a shift by counting the float in the drawer.
--   2. Every cash payment taken while the shift is open is tied to that shift by the SERVER
--      (a trigger on payments; the browser never chooses the shift).
--   3. At the end the receptionist CLOSES the shift by typing what they counted. They are never
--      shown what the drawer should hold. Only AFTER the count is saved does the server work out
--      expected = float + cash payments in the shift, and the difference.
--   4. A different person (owner, manager or finance) REVIEWS the closed shift and writes a note.
--      Nobody can review a shift they ran themselves.
--   5. Nothing is deleted. Every change is written to the audit log.
--
-- HOW BLINDNESS WORKS
--   * cash_shifts.expected_amount / difference are NULL while a shift is open and are only written
--     inside close_cash_shift(), in the same statement that stores the count. There is no running
--     total column for the shift owner to read.
--   * LIMIT (be honest with the owner): any signed-in staff member can already read the payments
--     table (existing "Staff can view payments" policy). A determined receptionist could add up
--     their own cash payments by hand. The blind count stops casual and accidental "balancing";
--     it cannot stop someone who deliberately adds payments up. Fully closing that gap means
--     narrowing the payments read policy for reception (a separate, bigger change).
--
-- DECISIONS FOR THE OWNER (flagged, defaults chosen so the script works today)
--   * cash_difference_threshold() = GH 10.00. A closed shift whose difference (short or over) is
--     that size or more is marked needs_attention. PRODUCT.md lists this threshold as UNDECIDED.
--     Change the number in that one function to change it. Any non-zero difference is still shown.
--   * A cash payment with NO open shift for the person recording it is REFUSED (recommended, so
--     cash can never be taken "off the books"). To allow it instead, change the trigger to leave
--     cash_shift_id null; those payments would then appear in no drawer count.
--   * A pending (not yet confirmed) cash payment counts toward the expected drawer, because the
--     cash is physically in the drawer. Status 'failed'/'cancelled' (if they appear later) do not.
--   * Cash refunds paid out of the drawer are not built yet; when they are, they must subtract here.
--
-- ERRORS: messages meant for people use SQLSTATE P0001 so the app shows their text as written.

begin;

-- 1. Threshold (one place to change) ------------------------------------------------------------
create or replace function public.cash_difference_threshold() returns numeric
language sql immutable as $$ select 10::numeric $$;

-- 2. The shifts table ----------------------------------------------------------------------------
create table if not exists public.cash_shifts (
  id               uuid primary key default gen_random_uuid(),
  opened_by        uuid not null references public.staff (id),
  opened_by_name   text not null,                      -- name copied at the time, so finance can read it
  opening_float    numeric(12,2) not null check (opening_float >= 0),
  opened_at        timestamptz not null default now(),
  closed_at        timestamptz,
  counted_amount   numeric(12,2) check (counted_amount >= 0),   -- what the person typed, blind
  expected_amount  numeric(12,2),                      -- float + cash payments; written ONLY at close
  difference       numeric(12,2),                      -- counted - expected; negative = SHORT, positive = OVER
  needs_attention  boolean,                            -- |difference| >= cash_difference_threshold() at close
  status           text not null default 'open' check (status in ('open', 'closed', 'reviewed')),
  reviewed_by      uuid references public.staff (id),
  reviewed_by_name text,
  reviewed_at      timestamptz,
  review_note      text,
  constraint cash_shift_open_is_blank check (
    status <> 'open' or (closed_at is null and counted_amount is null and expected_amount is null and difference is null)
  ),
  constraint cash_shift_closed_is_complete check (
    status = 'open' or (closed_at is not null and counted_amount is not null and expected_amount is not null and difference is not null)
  ),
  constraint cash_shift_reviewed_is_complete check (
    status <> 'reviewed' or (reviewed_by is not null and reviewed_at is not null and reviewed_by <> opened_by)
  )
);

-- One open shift per person at a time (enforced by the database, not just the screen)
create unique index if not exists cash_shifts_one_open_per_person
  on public.cash_shifts (opened_by) where status = 'open';
create index if not exists cash_shifts_opened_at_idx on public.cash_shifts (opened_at desc);

alter table public.cash_shifts enable row level security;
revoke all on public.cash_shifts from anon, authenticated;
grant select on public.cash_shifts to authenticated;       -- reads only; writes go through the functions below

drop policy if exists "Staff see their own cash shifts" on public.cash_shifts;
create policy "Staff see their own cash shifts" on public.cash_shifts
  for select to authenticated using (opened_by = auth.uid() and public.is_staff());
drop policy if exists "Owner, manager and finance see all cash shifts" on public.cash_shifts;
create policy "Owner, manager and finance see all cash shifts" on public.cash_shifts
  for select to authenticated
  using (public.has_staff_role(array['owner','manager','finance']::public.staff_role[]));
-- No insert/update/delete policy: nobody changes a shift except through the functions.

drop trigger if exists audit_row on public.cash_shifts;
create trigger audit_row after insert or update or delete on public.cash_shifts
  for each row execute function public.audit_row();

-- No deletes, ever (not even by the database owner role through the app)
create or replace function public.cash_shifts_no_delete() returns trigger
language plpgsql as $$
begin
  raise exception 'Cash shifts cannot be deleted' using errcode = '42501';
end $$;
drop trigger if exists cash_shifts_no_delete on public.cash_shifts;
create trigger cash_shifts_no_delete before delete on public.cash_shifts
  for each row execute function public.cash_shifts_no_delete();

-- 3. Link payments to the shift --------------------------------------------------------------------
alter table public.payments
  add column if not exists recorded_by   uuid references public.staff (id),
  add column if not exists cash_shift_id uuid references public.cash_shifts (id);
create index if not exists payments_cash_shift_idx on public.payments (cash_shift_id) where cash_shift_id is not null;

-- HOW THE LINK IS SET: when a payment row is INSERTED. The person taking the money is auth.uid()
-- (payments are created by SECURITY DEFINER functions that run as the signed-in caller). If the
-- method is cash the server finds THAT PERSON'S open shift, locks it (so a close cannot slip in
-- between), and writes cash_shift_id. No open shift = the cash payment is refused.
-- Confirming a payment later (confirm_payment, by finance) only changes its status, never its shift.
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
    raise exception 'Open your cash shift before taking cash' using errcode = 'P0001';
  end if;
  new.cash_shift_id := v_shift;
  return new;
end $$;
drop trigger if exists payments_link_cash_shift on public.payments;
create trigger payments_link_cash_shift before insert on public.payments
  for each row execute function public.payments_link_cash_shift();

-- A cash payment cannot be moved to another drawer, or have its amount/method changed, afterwards.
create or replace function public.payments_cash_guard() returns trigger
language plpgsql as $$
begin
  if new.cash_shift_id is distinct from old.cash_shift_id
     or (old.cash_shift_id is not null and (new.amount <> old.amount or new.method <> old.method)) then
    raise exception 'A cash payment cannot be moved or changed after it is recorded' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists payments_cash_guard on public.payments;
create trigger payments_cash_guard before update on public.payments
  for each row execute function public.payments_cash_guard();

-- 4. Open a shift ----------------------------------------------------------------------------------
create or replace function public.open_cash_shift(p_float numeric)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  s public.cash_shifts;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can open a cash shift' using errcode = '42501';
  end if;
  if p_float is null or p_float < 0 or p_float > 1000000 then
    raise exception 'Count the float in the drawer and enter it (0 or more)' using errcode = 'P0001';
  end if;
  select full_name into v_name from staff where id = auth.uid();

  if exists (select 1 from cash_shifts where opened_by = auth.uid() and status = 'open') then
    raise exception 'You already have a cash shift open' using errcode = 'P0001';
  end if;

  insert into cash_shifts (opened_by, opened_by_name, opening_float)
  values (auth.uid(), v_name, round(p_float, 2))
  returning * into s;

  return json_build_object('id', s.id, 'opened_at', s.opened_at, 'opening_float', s.opening_float);
end $$;

-- 5. What the person sees while the shift is open: NEVER the expected total ------------------------
create or replace function public.my_cash_shift()
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  s public.cash_shifts;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff have a cash drawer' using errcode = '42501';
  end if;
  select * into s from cash_shifts where opened_by = auth.uid() and status = 'open';
  if s.id is null then
    return null;
  end if;
  return json_build_object(
    'id', s.id,
    'opened_at', s.opened_at,
    'opening_float', s.opening_float,
    'cash_payments_count', (select count(*) from payments
                             where cash_shift_id = s.id and status in ('pending', 'confirmed'))
  );
end $$;

-- 6. Close a shift (BLIND) -------------------------------------------------------------------------
create or replace function public.close_cash_shift(p_counted numeric)
returns json
language plpgsql security definer set search_path = public as $$
declare
  s public.cash_shifts;
  v_cash numeric;
  v_expected numeric;
  v_diff numeric;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can close a cash shift' using errcode = '42501';
  end if;
  if p_counted is null or p_counted < 0 or p_counted > 10000000 then
    raise exception 'Count the cash in the drawer and enter the total (0 or more)' using errcode = 'P0001';
  end if;

  -- Locking the shift row also blocks a cash payment from being linked while we add up
  select * into s from cash_shifts where opened_by = auth.uid() and status = 'open' for update;
  if s.id is null then
    raise exception 'You do not have a cash shift open' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount), 0) into v_cash from payments
   where cash_shift_id = s.id and status in ('pending', 'confirmed');
  v_expected := round(s.opening_float + v_cash, 2);
  v_diff := round(p_counted, 2) - v_expected;

  update cash_shifts
     set status = 'closed',
         closed_at = now(),
         counted_amount = round(p_counted, 2),
         expected_amount = v_expected,
         difference = v_diff,
         needs_attention = abs(v_diff) >= public.cash_difference_threshold()
   where id = s.id
   returning * into s;

  return json_build_object(
    'id', s.id, 'status', s.status, 'closed_at', s.closed_at,
    'opening_float', s.opening_float, 'counted_amount', s.counted_amount,
    'expected_amount', s.expected_amount, 'difference', s.difference,
    'needs_attention', s.needs_attention
  );
end $$;

-- 7. Review a closed shift (someone else, with a note) ---------------------------------------------
create or replace function public.review_cash_shift(p_id uuid, p_note text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  s public.cash_shifts;
  v_name text;
begin
  if not public.has_staff_role(array['owner','manager','finance']::public.staff_role[]) then
    raise exception 'Only the owner, a manager or finance can review a cash shift' using errcode = '42501';
  end if;

  select * into s from cash_shifts where id = p_id for update;
  if s.id is null then
    raise exception 'Cash shift not found' using errcode = 'P0002';
  end if;
  if s.opened_by = auth.uid() then
    raise exception 'You cannot review a shift you ran yourself. Ask someone else to review it.' using errcode = 'P0001';
  end if;
  if s.status = 'reviewed' then
    return json_build_object('id', s.id, 'status', s.status, 'changed', false);
  end if;
  if s.status <> 'closed' then
    raise exception 'This shift is still open. It can be reviewed after it is closed.' using errcode = 'P0001';
  end if;
  if s.difference <> 0 and length(btrim(coalesce(p_note, ''))) < 5 then
    raise exception 'The count was not exact. Write a short note saying what you found (at least 5 letters).'
      using errcode = 'P0001';
  end if;

  select full_name into v_name from staff where id = auth.uid();
  update cash_shifts
     set status = 'reviewed', reviewed_by = auth.uid(), reviewed_by_name = v_name,
         reviewed_at = now(), review_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = s.id;

  return json_build_object('id', s.id, 'status', 'reviewed', 'changed', true);
end $$;

-- 8. Who may call what ------------------------------------------------------------------------------
revoke execute on function public.open_cash_shift(numeric)        from public, anon;
revoke execute on function public.my_cash_shift()                 from public, anon;
revoke execute on function public.close_cash_shift(numeric)       from public, anon;
revoke execute on function public.review_cash_shift(uuid, text)   from public, anon;
grant  execute on function public.open_cash_shift(numeric)        to authenticated;
grant  execute on function public.my_cash_shift()                 to authenticated;
grant  execute on function public.close_cash_shift(numeric)       to authenticated;
grant  execute on function public.review_cash_shift(uuid, text)   to authenticated;

commit;
