-- NOT APPLIED. Phase 4: extras on the bill (food, drinks, laundry, late checkout, airport pickup, damage, other).
-- Requires security_hardening.sql, phase1_roles_and_audit.sql, phase2_bookings.sql and phase3_night_audit.sql
-- (charges.business_date). One transaction. Safe to re-run. Test first with phase4_extras.dryrun.sql.
--
-- WHAT THIS DOES
--   * services: the small price list the owner or a manager keeps (name, plain category, price in GH₵, active).
--     Nothing is deleted: a service that is no longer sold is switched off (active = false).
--     Changed only through save_service() (owner/manager). Everyone at the front office can read it.
--   * charges gets the extra's details (kind, quantity, unit price, list price, who added it, why the price
--     was changed, void details). Room charges posted by the night audit are untouched (kind stays null).
--   * post_extra_charge(): the ONLY way an extra reaches a bill. Owner, manager or reception.
--       - the guest must be staying (checked in). After check-out only an owner or manager may add one, with a reason.
--       - a price different from the list price, or a custom "Other" line, needs a reason and is flagged
--         (price_override = true) so it shows on the owner's attention list.
--       - business_date follows the night audit's rule (Africa/Accra, day rolls over at 06:00). If that day is
--         already closed by the night audit, the extra goes on the next business day, so a closed day never changes.
--       - one client request id = one charge (a double tap or retry never charges twice).
--       - folio balance and reservation balance move by exactly the amount, in the same transaction.
--   * void_extra_charge(): mistakes are voided, never deleted. Owner or manager only, and NOT the person who
--     added the charge (two-person rule). It writes a matching negative "void" charge (so the ledger rule
--     balance = sum(charges) - confirmed payments still holds) and stamps the original with who, when and why.
--   * Every insert and update is written to audit_log by the existing audit_row trigger (services gets one too).
--
-- Errors meant for people use SQLSTATE P0001 (see src/lib/errors.ts).

begin;

-- 1. The price list --------------------------------------------------------------------------------
create table if not exists public.services (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  category    text not null check (category in ('food','drinks','laundry','late_checkout','airport_pickup','damage','other')),
  price       numeric(12,2) not null check (price > 0 and price <= 50000),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.staff (id) on delete set null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.staff (id) on delete set null
);
create unique index if not exists services_name_key on public.services (lower(btrim(name)));

alter table public.services enable row level security;
revoke all on public.services from anon, authenticated;
grant select on public.services to authenticated;
drop policy if exists "Front office and finance read the price list" on public.services;
create policy "Front office and finance read the price list" on public.services
  for select to authenticated
  using (public.has_staff_role(array['owner','manager','reception','finance']::public.staff_role[]));
-- No insert / update / delete policy: only save_service() writes.

drop trigger if exists audit_row on public.services;
create trigger audit_row after insert or update or delete on public.services
  for each row execute function public.audit_row();

-- 2. Extra details on charges ----------------------------------------------------------------------
alter table public.charges
  add column if not exists kind               text,
  add column if not exists service_id         uuid references public.services (id),
  add column if not exists category           text,
  add column if not exists quantity           integer,
  add column if not exists unit_price         numeric(12,2),
  add column if not exists list_price         numeric(12,2),
  add column if not exists price_override     boolean not null default false,
  add column if not exists price_reason       text,
  add column if not exists after_checkout     boolean not null default false,
  add column if not exists created_by         uuid references public.staff (id) on delete set null,
  add column if not exists created_by_name    text,
  add column if not exists request_id         uuid,
  add column if not exists voided_at          timestamptz,
  add column if not exists voided_by          uuid references public.staff (id) on delete set null,
  add column if not exists voided_by_name     text,
  add column if not exists void_reason        text,
  add column if not exists reverses_charge_id uuid references public.charges (id);

alter table public.charges drop constraint if exists charges_kind_check;
alter table public.charges add constraint charges_kind_check
  check (kind is null or kind in ('extra', 'extra_void'));

-- A double tap or a retry with the same request id can only ever post one charge
create unique index if not exists charges_request_id_key on public.charges (request_id) where request_id is not null;
-- A charge can be voided once
create unique index if not exists charges_void_once_key on public.charges (reverses_charge_id) where reverses_charge_id is not null;
create index if not exists charges_extra_idx on public.charges (created_at desc) where kind = 'extra';

-- 3. Helpers ------------------------------------------------------------------------------------------
-- The business date a charge posted now belongs to: the night audit's rule, moved on a day when that day
-- is already closed.
create or replace function public.extras_business_date()
returns date
language plpgsql stable security definer set search_path = public as $$
declare
  v_property uuid;
  v_tz       text;
  v_date     date;
begin
  select p.id, coalesce(p.timezone, 'Africa/Accra') into v_property, v_tz
    from public.properties p order by p.created_at limit 1;
  v_tz := coalesce(v_tz, 'Africa/Accra');
  v_date := ((now() at time zone v_tz) - interval '6 hours')::date;
  if exists (select 1 from public.night_audits a
              where a.property_id = v_property and a.business_date = v_date and a.status = 'closed') then
    v_date := v_date + 1;
  end if;
  return v_date;
end $$;
revoke execute on function public.extras_business_date() from public, anon, authenticated;

-- 4. Owner/manager keep the price list ------------------------------------------------------------------
create or replace function public.save_service(
  p_id       uuid,
  p_name     text,
  p_category text,
  p_price    numeric,
  p_active   boolean default true
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v      public.services;
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only an owner or manager can change the price list' using errcode = '42501';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'Give the extra a short name (2 to 60 letters)' using errcode = 'P0001';
  end if;
  if p_category is null or p_category not in ('food','drinks','laundry','late_checkout','airport_pickup','damage','other') then
    raise exception 'Pick what kind of extra this is' using errcode = 'P0001';
  end if;
  if p_price is null or p_price <= 0 or p_price > 50000 then
    raise exception 'The price must be more than GH₵ 0 and at most GH₵ 50,000' using errcode = 'P0001';
  end if;
  if exists (select 1 from services s where lower(btrim(s.name)) = lower(v_name) and s.id is distinct from p_id) then
    raise exception '"%" is already on the price list', v_name using errcode = 'P0001';
  end if;

  if p_id is null then
    insert into services (name, category, price, active, created_by, updated_by)
      values (v_name, p_category, round(p_price, 2), coalesce(p_active, true), auth.uid(), auth.uid())
      returning * into v;
  else
    update services
       set name = v_name, category = p_category, price = round(p_price, 2), active = coalesce(p_active, active),
           updated_at = now(), updated_by = auth.uid()
     where id = p_id
     returning * into v;
    if v.id is null then
      raise exception 'That extra could not be found' using errcode = 'P0001';
    end if;
  end if;

  return json_build_object('id', v.id, 'name', v.name, 'category', v.category, 'price', v.price, 'active', v.active);
end $$;

-- 5. Add an extra to a bill ------------------------------------------------------------------------------
create or replace function public.post_extra_charge(
  p_reservation_id uuid,
  p_service_id     uuid,
  p_name           text,
  p_category       text,
  p_quantity       integer,
  p_unit_price     numeric,
  p_reason         text,
  p_request_id     uuid
) returns json
language plpgsql security definer set search_path = public as $$
declare
  r          public.reservations;
  s          public.services;
  f          public.folios;
  c          public.charges;
  v_uid      uuid := auth.uid();
  v_actor    text;
  v_name     text;
  v_category text;
  v_list     numeric;
  v_price    numeric := round(coalesce(p_unit_price, 0), 2);
  v_qty      integer := coalesce(p_quantity, 0);
  v_reason   text := nullif(btrim(coalesce(p_reason, '')), '');
  v_override boolean := false;
  v_after    boolean := false;
  v_amount   numeric;
  v_balance  numeric;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'Only front-office staff can add extras to a bill' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'Missing request id' using errcode = 'P0001';
  end if;

  -- Same request again (double tap, retry): hand back the first charge, post nothing
  select * into c from charges where request_id = p_request_id;
  if c.id is not null then
    return json_build_object('charge_id', c.id, 'amount', c.amount, 'description', c.description,
                             'changed', false, 'flagged', c.price_override or c.after_checkout);
  end if;

  select * into r from reservations where id = p_reservation_id for update;
  if r.id is null then
    raise exception 'That booking could not be found' using errcode = 'P0001';
  end if;
  if r.status = 'checked_out' then
    if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
      raise exception 'The guest has checked out. Only a manager can add an extra now.' using errcode = 'P0001';
    end if;
    v_after := true;
  elsif r.status <> 'checked_in' then
    raise exception 'Extras can only be added while the guest is staying' using errcode = 'P0001';
  end if;

  if v_qty < 1 or v_qty > 50 then
    raise exception 'The number must be between 1 and 50' using errcode = 'P0001';
  end if;
  if v_price <= 0 or v_price > 50000 then
    raise exception 'The price must be more than GH₵ 0 and at most GH₵ 50,000' using errcode = 'P0001';
  end if;

  if p_service_id is not null then
    select * into s from services where id = p_service_id;
    if s.id is null or not s.active then
      raise exception 'That extra is not on the price list any more. Refresh and pick again.' using errcode = 'P0001';
    end if;
    v_name := s.name;
    v_category := s.category;
    v_list := s.price;
    v_override := v_price <> s.price;
  else
    -- A custom line ("Other"): always needs a reason and is always flagged
    v_name := btrim(coalesce(p_name, ''));
    v_category := coalesce(p_category, 'other');
    if char_length(v_name) < 2 or char_length(v_name) > 60 then
      raise exception 'Say what the extra is (2 to 60 letters)' using errcode = 'P0001';
    end if;
    if v_category not in ('food','drinks','laundry','late_checkout','airport_pickup','damage','other') then
      raise exception 'Unknown kind of extra' using errcode = 'P0001';
    end if;
    v_list := null;
    v_override := true;
  end if;

  if (v_override or v_after) and (v_reason is null or char_length(v_reason) < 5) then
    raise exception '%', case
      when v_after then 'Say why this is added after check-out (at least 5 letters)'
      when p_service_id is null then 'Say why this extra is not on the price list (at least 5 letters)'
      else 'Say why the price is different from the list price (at least 5 letters)' end
      using errcode = 'P0001';
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'Keep the reason short (300 letters at most)' using errcode = 'P0001';
  end if;

  v_amount := round(v_qty * v_price, 2);
  select full_name into v_actor from staff where id = v_uid;

  -- The bill: the booking's first folio, locked so a payment cannot race this. Created if missing.
  select * into f from folios where reservation_id = r.id order by created_at limit 1 for update;
  if f.id is null then
    insert into folios (reservation_id, balance, status) values (r.id, 0, 'open') returning * into f;
  end if;

  insert into charges (folio_id, description, amount, business_date, kind, service_id, category, quantity,
                       unit_price, list_price, price_override, price_reason, after_checkout,
                       created_by, created_by_name, request_id)
    values (f.id, v_qty || ' × ' || v_name, v_amount, public.extras_business_date(), 'extra', s.id, v_category, v_qty,
            v_price, v_list, v_override, v_reason, v_after, v_uid, v_actor, p_request_id)
    returning * into c;

  v_balance := coalesce(f.balance, 0) + v_amount;
  update folios set balance = v_balance, status = case when v_balance <= 0 then 'settled' else 'open' end where id = f.id;
  update reservations
     set balance = (select coalesce(sum(balance), 0) from folios where reservation_id = r.id)
   where id = r.id;

  return json_build_object('charge_id', c.id, 'amount', v_amount, 'description', c.description, 'changed', true,
                           'flagged', v_override or v_after, 'folio_balance', v_balance);
end $$;

-- 6. Void a mistake (two-person rule) ----------------------------------------------------------------------
create or replace function public.void_extra_charge(p_charge_id uuid, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  c         public.charges;
  f         public.folios;
  v_uid     uuid := auth.uid();
  v_actor   text;
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
  v_void_id uuid;
  v_balance numeric;
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only an owner or manager can void an extra' using errcode = '42501';
  end if;

  select * into c from charges where id = p_charge_id for update;
  if c.id is null or c.kind is distinct from 'extra' then
    raise exception 'That extra could not be found' using errcode = 'P0001';
  end if;
  if c.voided_at is not null then
    return json_build_object('charge_id', c.id, 'changed', false, 'voided_at', c.voided_at);
  end if;
  if c.created_by = v_uid then
    raise exception 'You added this extra, so someone else must void it' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) < 5 then
    raise exception 'Say why this extra is voided (at least 5 letters)' using errcode = 'P0001';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'Keep the reason short (300 letters at most)' using errcode = 'P0001';
  end if;

  select * into f from folios where id = c.folio_id for update;
  select full_name into v_actor from staff where id = v_uid;

  insert into charges (folio_id, description, amount, business_date, kind, service_id, category, quantity,
                       unit_price, created_by, created_by_name, reverses_charge_id, void_reason)
    values (c.folio_id, 'Void: ' || c.description, -c.amount, public.extras_business_date(), 'extra_void',
            c.service_id, c.category, c.quantity, c.unit_price, v_uid, v_actor, c.id, v_reason)
    returning id into v_void_id;

  update charges
     set voided_at = now(), voided_by = v_uid, voided_by_name = v_actor, void_reason = v_reason
   where id = c.id;

  v_balance := coalesce(f.balance, 0) - c.amount;
  update folios set balance = v_balance, status = case when v_balance <= 0 then 'settled' else 'open' end where id = f.id;
  update reservations
     set balance = (select coalesce(sum(balance), 0) from folios where reservation_id = f.reservation_id)
   where id = f.reservation_id;

  return json_build_object('charge_id', c.id, 'void_charge_id', v_void_id, 'changed', true,
                           'amount', c.amount, 'folio_balance', v_balance);
end $$;

revoke execute on function public.save_service(uuid, text, text, numeric, boolean) from public, anon;
revoke execute on function public.post_extra_charge(uuid, uuid, text, text, integer, numeric, text, uuid) from public, anon;
revoke execute on function public.void_extra_charge(uuid, text) from public, anon;
grant  execute on function public.save_service(uuid, text, text, numeric, boolean) to authenticated;
grant  execute on function public.post_extra_charge(uuid, uuid, text, text, integer, numeric, text, uuid) to authenticated;
grant  execute on function public.void_extra_charge(uuid, text) to authenticated;

commit;
