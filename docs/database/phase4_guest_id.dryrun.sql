-- DRY RUN for phase4_guest_id.sql. Everything below runs in ONE transaction and is ROLLED BACK: nothing is kept.
-- It applies the script, creates pretend staff (one per role), rooms, guests and stays, and prints PASS/FAIL
-- rows (selected at the end, before the rollback). Every row should say PASS. Built from phase4_guest_id.sql (its begin/commit removed) plus the tests below;
-- rebuild it if the script changes.

begin;

-- NOT APPLIED. Phase 4: guest ID at check-in (the Ghana guest register).
-- Requires security_hardening.sql, phase1_roles_and_audit.sql and front_desk_and_payments.sql. One transaction.
-- Safe to re-run. Test first with phase4_guest_id.dryrun.sql.
--
-- WHAT THIS DOES
--   * guest_identity: one row per guest with ID type, ID number, nationality and address.
--     The ID number is personal data. Owner, manager and reception may read the row, but NOT the id_number
--     column: the browser only ever gets id_masked ("GHA-•••••••12-3"). The full number comes only from
--     reveal_guest_id(), which writes who looked to the audit log. Housekeeping, maintenance and finance
--     cannot read the table at all.
--   * guest_register: a snapshot taken at every check-in (name, nationality, ID, room, dates, who checked in,
--     and the manager's reason when a guest was checked in without an ID). Owner and manager only.
--     guest_register_report() lists it for a date range; with p_full = true it returns full ID numbers for
--     printing and writes that to the audit log.
--   * check_in_reservation() is EXTENDED (same name, new optional arguments; the one-argument version is
--     replaced so calls are not ambiguous). Check-in cannot finish without an ID for the lead guest unless
--     the guest already has one on file, or an owner/manager gives a reason (flagged on the attention list).
--   * The audit log never holds a full ID number: these two tables use audit_row_pii(), which writes the
--     masked number instead.
--
-- ID rules: Ghana Card is GHA-XXXXXXXXX-X (9 digits, then 1). Typed with or without dashes/spaces, stored as
-- GHA-123456789-0. Other ID types are free text (3 to 30 letters and digits), stored in capitals.
-- These rules match src/features/guest-id/id-rules.ts.
--
-- Errors meant for people use SQLSTATE P0001 (see src/lib/errors.ts).


-- 1. ID helpers ------------------------------------------------------------------------------------
-- Returns the stored form of an ID number, or raises P0001 with a hint staff can act on.
create or replace function public.normalise_id_number(p_type text, p_number text)
returns text
language plpgsql immutable set search_path = public as $$
declare
  v_raw   text := upper(btrim(coalesce(p_number, '')));
  v_plain text;
begin
  if p_type is null or p_type not in ('ghana_card','passport','drivers_licence','voter_id','other') then
    raise exception 'Pick the kind of ID' using errcode = 'P0001';
  end if;
  if p_type = 'ghana_card' then
    v_plain := regexp_replace(v_raw, '[^A-Z0-9]', '', 'g');
    if v_plain !~ '^GHA[0-9]{10}$' then
      raise exception 'A Ghana Card number looks like GHA-123456789-0 (GHA, 9 digits, then 1 digit)' using errcode = 'P0001';
    end if;
    return 'GHA-' || substr(v_plain, 4, 9) || '-' || substr(v_plain, 13, 1);
  end if;
  v_raw := regexp_replace(v_raw, '\s+', ' ', 'g');
  if char_length(regexp_replace(v_raw, '[^A-Z0-9]', '', 'g')) < 3 or char_length(v_raw) > 30 then
    raise exception 'Type the ID number as it is printed on the card (3 to 30 letters and digits)' using errcode = 'P0001';
  end if;
  if v_raw ~ '[^A-Z0-9 /-]' then
    raise exception 'An ID number has only letters, digits, spaces, / and -' using errcode = 'P0001';
  end if;
  return v_raw;
end $$;

-- "GHA-123456789-0" -> "GHA-•••••••89-0"; anything else keeps its last 3 characters: "G1234567" -> "•••••567".
create or replace function public.mask_id_number(p_type text, p_number text)
returns text
language sql immutable set search_path = public as $$
  select case
    when p_number is null or p_number = '' then null
    when p_type = 'ghana_card' and p_number ~ '^GHA-[0-9]{9}-[0-9]$'
      then 'GHA-' || repeat('•', 7) || substr(p_number, 12, 2) || '-' || substr(p_number, 15, 1)
    when char_length(p_number) <= 4 then repeat('•', greatest(char_length(p_number) - 1, 1)) || right(p_number, 1)
    else repeat('•', char_length(p_number) - 3) || right(p_number, 3)
  end;
$$;

-- Audit trigger for the two ID tables: like audit_row(), but the full number never reaches audit_log.
create or replace function public.audit_row_pii() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_num_changed boolean := (v_old ->> 'id_number') is distinct from (v_new ->> 'id_number');
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  v_old := v_old - 'id_number';
  v_new := case when v_new is null then null
                else (v_new - 'id_number') || jsonb_build_object('id_number_changed', tg_op = 'UPDATE' and v_num_changed) end;
  insert into audit_log (actor_id, actor_name, action, table_name, row_id, old_data, new_data)
  values (auth.uid(), (select full_name from staff where id = auth.uid()), lower(tg_op), tg_table_name,
          coalesce(v_new ->> 'id', v_new ->> 'guest_id', v_old ->> 'id', v_old ->> 'guest_id'), v_old, v_new);
  return coalesce(new, old);
end $$;

-- 2. The guest's ID on file ----------------------------------------------------------------------------
create table if not exists public.guest_identity (
  guest_id    uuid primary key references public.guests (id),
  id_type     text not null check (id_type in ('ghana_card','passport','drivers_licence','voter_id','other')),
  id_number   text not null check (char_length(id_number) between 3 and 30),
  id_masked   text not null,
  nationality text not null default 'Ghanaian' check (char_length(btrim(nationality)) between 2 and 60),
  address     text check (address is null or char_length(address) <= 200),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.staff (id) on delete set null
);

alter table public.guest_identity enable row level security;
revoke all on public.guest_identity from anon, authenticated;
-- Column grant: every column EXCEPT id_number. "select *" from the browser fails on purpose.
grant select (guest_id, id_type, id_masked, nationality, address, updated_at) on public.guest_identity to authenticated;
drop policy if exists "Front office reads guest ID (masked)" on public.guest_identity;
create policy "Front office reads guest ID (masked)" on public.guest_identity
  for select to authenticated
  using (public.has_staff_role(array['owner','manager','reception']::public.staff_role[]));

drop trigger if exists audit_row on public.guest_identity;
drop trigger if exists audit_row_pii on public.guest_identity;
create trigger audit_row_pii after insert or update or delete on public.guest_identity
  for each row execute function public.audit_row_pii();

-- 3. The register: one snapshot per check-in -------------------------------------------------------------
create table if not exists public.guest_register (
  id                 uuid primary key default gen_random_uuid(),
  reservation_id     uuid not null unique references public.reservations (id),
  guest_id           uuid not null references public.guests (id),
  property_id        uuid references public.properties (id),
  guest_name         text not null,
  phone              text,
  address            text,
  nationality        text,
  id_type            text,
  id_number          text,
  id_masked          text,
  unit_name          text,
  arrival            date not null,
  departure          date not null,
  checked_in_at      timestamptz not null default now(),
  checked_in_by      uuid references public.staff (id) on delete set null,
  checked_in_by_name text,
  no_id_reason       text,
  check (id_number is not null or no_id_reason is not null)
);
create index if not exists guest_register_at_idx on public.guest_register (checked_in_at desc);

alter table public.guest_register enable row level security;
revoke all on public.guest_register from anon, authenticated;
grant select (id, reservation_id, guest_id, property_id, guest_name, phone, address, nationality, id_type, id_masked,
              unit_name, arrival, departure, checked_in_at, checked_in_by, checked_in_by_name, no_id_reason)
  on public.guest_register to authenticated;
drop policy if exists "Owner and manager read the guest register" on public.guest_register;
create policy "Owner and manager read the guest register" on public.guest_register
  for select to authenticated
  using (public.has_staff_role(array['owner','manager']::public.staff_role[]));

drop trigger if exists audit_row on public.guest_register;
drop trigger if exists audit_row_pii on public.guest_register;
create trigger audit_row_pii after insert or update or delete on public.guest_register
  for each row execute function public.audit_row_pii();

-- 4. Full number on tap (allowed roles only, always audited) ---------------------------------------------
create or replace function public.reveal_guest_id(p_guest_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  gi public.guest_identity;
begin
  if not public.has_staff_role(array['owner','manager','reception']::public.staff_role[]) then
    raise exception 'You are not allowed to see ID numbers' using errcode = '42501';
  end if;
  select * into gi from guest_identity where guest_id = p_guest_id;
  if gi.guest_id is null then
    raise exception 'This guest has no ID on file' using errcode = 'P0001';
  end if;
  insert into audit_log (actor_id, actor_name, action, table_name, row_id, new_data)
  values (auth.uid(), (select full_name from staff where id = auth.uid()), 'update', 'guest_id_view', p_guest_id::text,
          jsonb_build_object('event', 'viewed_full_id', 'id_type', gi.id_type, 'id_masked', gi.id_masked,
                             'guest', (select full_name from guests where id = p_guest_id)));
  return json_build_object('guest_id', gi.guest_id, 'id_type', gi.id_type, 'id_number', gi.id_number);
end $$;

-- 5. The register for a date range (owner/manager). p_full = true returns full numbers, and is audited ------
create or replace function public.guest_register_report(p_from date, p_to date, p_full boolean default false)
returns table (
  reservation_id uuid, guest_id uuid, guest_name text, phone text, address text, nationality text,
  id_type text, id_number text, unit_name text, arrival date, departure date, checked_in_at timestamptz,
  checked_in_by_name text, no_id_reason text, checked_out boolean
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only an owner or manager can open the guest register' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Pick a start date and an end date after it' using errcode = 'P0001';
  end if;
  if p_to - p_from > 366 then
    raise exception 'Pick at most one year at a time' using errcode = 'P0001';
  end if;
  if p_full then
    insert into audit_log (actor_id, actor_name, action, table_name, row_id, new_data)
    values (auth.uid(), (select full_name from staff where id = auth.uid()), 'update', 'guest_id_view', null,
            jsonb_build_object('event', 'printed_register', 'from', p_from, 'to', p_to));
  end if;
  return query
    select g.reservation_id, g.guest_id, g.guest_name, g.phone, g.address, g.nationality, g.id_type,
           case when p_full then g.id_number else g.id_masked end,
           g.unit_name, g.arrival,
           -- the stay may have been shortened or extended since check-in
           coalesce((r.checked_out_at at time zone 'Africa/Accra')::date, r.check_out, g.departure),
           g.checked_in_at, g.checked_in_by_name, g.no_id_reason, r.status = 'checked_out'
      from guest_register g
      join reservations r on r.id = g.reservation_id
     where (g.checked_in_at at time zone 'Africa/Accra')::date between p_from and p_to
     order by g.checked_in_at;
end $$;

-- 6. Check-in, extended with the ID -------------------------------------------------------------------------
drop function if exists public.check_in_reservation(uuid);

create or replace function public.check_in_reservation(
  p_reservation_id uuid,
  p_id_type        text default null,
  p_id_number      text default null,
  p_nationality    text default null,
  p_phone          text default null,
  p_address        text default null,
  p_no_id_reason   text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  r          public.reservations;
  g          public.guests;
  gi         public.guest_identity;
  v_uid      uuid := auth.uid();
  v_number   text;
  v_nat      text := nullif(btrim(coalesce(p_nationality, '')), '');
  v_phone    text := nullif(btrim(coalesce(p_phone, '')), '');
  v_address  text := nullif(btrim(coalesce(p_address, '')), '');
  v_reason   text := nullif(btrim(coalesce(p_no_id_reason, '')), '');
  v_unit     text;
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

  -- The lead guest's ID: a new one typed now, the one on file, or a manager's reason for none
  select * into g from guests where id = r.guest_id for update;
  if v_nat is not null and char_length(v_nat) > 60 then
    raise exception 'Nationality is too long' using errcode = 'P0001';
  end if;
  if v_address is not null and char_length(v_address) > 200 then
    raise exception 'Keep the address short (200 letters at most)' using errcode = 'P0001';
  end if;

  if nullif(btrim(coalesce(p_id_number, '')), '') is not null then
    v_number := public.normalise_id_number(p_id_type, p_id_number);
    insert into guest_identity (guest_id, id_type, id_number, id_masked, nationality, address, updated_by)
      values (g.id, p_id_type, v_number, public.mask_id_number(p_id_type, v_number), coalesce(v_nat, 'Ghanaian'), v_address, v_uid)
      on conflict (guest_id) do update
        set id_type = excluded.id_type, id_number = excluded.id_number, id_masked = excluded.id_masked,
            nationality = coalesce(v_nat, guest_identity.nationality),
            address = coalesce(excluded.address, guest_identity.address),
            updated_at = now(), updated_by = v_uid;
    v_reason := null;
  else
    select * into gi from guest_identity where guest_id = g.id;
    if gi.guest_id is not null then
      if v_nat is not null or v_address is not null then
        update guest_identity
           set nationality = coalesce(v_nat, nationality), address = coalesce(v_address, address),
               updated_at = now(), updated_by = v_uid
         where guest_id = g.id;
      end if;
      v_reason := null;
    elsif v_reason is null then
      raise exception 'Add the guest''s ID (Ghana Card, passport or other) before check-in' using errcode = 'P0001';
    elsif not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
      raise exception 'Only a manager can check a guest in without an ID' using errcode = 'P0001';
    elsif char_length(v_reason) < 5 or char_length(v_reason) > 300 then
      raise exception 'Say why there is no ID (5 to 300 letters)' using errcode = 'P0001';
    end if;
  end if;
  select * into gi from guest_identity where guest_id = g.id;

  -- Phone only when the guest has none yet (never overwrite what is on file here)
  if v_phone is not null and nullif(btrim(coalesce(g.phone, '')), '') is null then
    if v_phone !~ '^\+?[0-9 ]{9,16}$' then
      raise exception 'Check the phone number' using errcode = 'P0001';
    end if;
    update guests set phone = v_phone where id = g.id;
    g.phone := v_phone;
  end if;

  update reservations set status = 'checked_in' where id = r.id;
  update units set status = 'occupied' where id = r.unit_id returning name into v_unit;

  -- Night audit only charges reservations that have a folio
  if not exists (select 1 from folios where reservation_id = r.id) then
    insert into folios (reservation_id, balance, status)
      values (r.id, coalesce(r.balance, 0), 'open');
  end if;

  insert into guest_register (reservation_id, guest_id, property_id, guest_name, phone, address, nationality,
                              id_type, id_number, id_masked, unit_name, arrival, departure,
                              checked_in_by, checked_in_by_name, no_id_reason)
    values (r.id, g.id, r.property_id, g.full_name, g.phone, gi.address, coalesce(gi.nationality, v_nat),
            gi.id_type, gi.id_number, gi.id_masked, v_unit, r.check_in, r.check_out,
            v_uid, (select full_name from staff where id = v_uid), v_reason)
    on conflict (reservation_id) do nothing;

  return json_build_object('reservation_id', r.id, 'status', 'checked_in', 'changed', true,
                           'id_on_file', gi.guest_id is not null, 'no_id_override', v_reason is not null);
end $$;

revoke execute on function public.normalise_id_number(text, text) from public, anon;
revoke execute on function public.mask_id_number(text, text) from public, anon;
revoke execute on function public.audit_row_pii() from public, anon, authenticated;
revoke execute on function public.reveal_guest_id(uuid) from public, anon;
revoke execute on function public.guest_register_report(date, date, boolean) from public, anon;
revoke execute on function public.check_in_reservation(uuid, text, text, text, text, text, text) from public, anon;
grant  execute on function public.normalise_id_number(text, text) to authenticated;
grant  execute on function public.mask_id_number(text, text) to authenticated;
grant  execute on function public.reveal_guest_id(uuid) to authenticated;
grant  execute on function public.guest_register_report(date, date, boolean) to authenticated;
grant  execute on function public.check_in_reservation(uuid, text, text, text, text, text, text) to authenticated;


-- ===================================================================================== tests
create or replace function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
end $$;

create temp table dryrun_results (n serial, result text, check_name text) on commit drop;
grant all on dryrun_results to authenticated;
grant usage on sequence dryrun_results_n_seq to authenticated;

create or replace function pg_temp.check(p_name text, p_ok boolean) returns void language plpgsql as $$
begin
  insert into dryrun_results (result, check_name) values (case when p_ok then 'PASS' else 'FAIL' end, p_name);
end $$;

do $$
declare
  v_prop  uuid := (select id from properties order by created_at limit 1);
  v_owner uuid := gen_random_uuid();
  v_mgr   uuid := gen_random_uuid();
  v_rec   uuid := gen_random_uuid();
  v_hk    uuid := gen_random_uuid();
  v_fin   uuid := gen_random_uuid();
  v_u1    uuid;
  v_u2    uuid;
  v_u3    uuid;
  v_g1    uuid;
  v_g2    uuid;
  v_r1    uuid;
  v_r2    uuid;
  v_r3    uuid;
  v_r     json;
  v_txt   text;
  v_n     int;
begin
  insert into auth.users (id, aud, role, email)
    select x, 'authenticated', 'authenticated', x::text || '@dryrun.invalid' from unnest(array[v_owner, v_mgr, v_rec, v_hk, v_fin]) x;
  insert into staff (id, property_id, full_name, roles, active) values
    (v_owner, v_prop, 'Dry Owner', array['owner']::staff_role[], true),
    (v_mgr,   v_prop, 'Dry Manager', array['manager']::staff_role[], true),
    (v_rec,   v_prop, 'Dry Reception', array['reception']::staff_role[], true),
    (v_hk,    v_prop, 'Dry Housekeeper', array['housekeeping']::staff_role[], true),
    (v_fin,   v_prop, 'Dry Finance', array['finance']::staff_role[], true);
  insert into units (property_id, name, type, status, rate) values (v_prop, 'DRY-911', 'room', 'ready', 300) returning id into v_u1;
  insert into units (property_id, name, type, status, rate) values (v_prop, 'DRY-912', 'room', 'ready', 300) returning id into v_u2;
  insert into units (property_id, name, type, status, rate) values (v_prop, 'DRY-913', 'room', 'ready', 300) returning id into v_u3;
  insert into guests (full_name) values ('Akosua Dryrun') returning id into v_g1;
  insert into guests (full_name, phone) values ('Kwame Dryrun', '+233240000001') returning id into v_g2;
  insert into reservations (property_id, guest_id, unit_id, check_in, check_out, status)
    values (v_prop, v_g1, v_u1, current_date, current_date + 2, 'confirmed') returning id into v_r1;
  insert into reservations (property_id, guest_id, unit_id, check_in, check_out, status)
    values (v_prop, v_g2, v_u2, current_date, current_date + 1, 'confirmed') returning id into v_r2;
  insert into reservations (property_id, guest_id, unit_id, check_in, check_out, status)
    values (v_prop, v_g1, v_u3, current_date + 500, current_date + 501, 'confirmed') returning id into v_r3;

  -- 1. ID rules
  perform pg_temp.check('Ghana Card typed loosely is stored as GHA-123456789-0',
    normalise_id_number('ghana_card', ' gha 123456789 0 ') = 'GHA-123456789-0');
  begin
    perform normalise_id_number('ghana_card', 'GHA-12345-6');
    perform pg_temp.check('a short Ghana Card number is refused', false);
  exception when others then
    perform pg_temp.check('a short Ghana Card number is refused', sqlstate = 'P0001');
  end;
  perform pg_temp.check('mask Ghana Card -> GHA-•••••••89-0', mask_id_number('ghana_card', 'GHA-123456789-0') = 'GHA-•••••••89-0');
  perform pg_temp.check('mask passport -> •••••567', mask_id_number('passport', 'G1234567') = '•••••567');

  -- 2. Reception cannot check in without an ID
  perform pg_temp.act_as(v_rec);
  begin
    perform check_in_reservation(v_r1);
    perform pg_temp.check('check-in without an ID is refused', false);
  exception when others then
    perform pg_temp.check('check-in without an ID is refused', sqlstate = 'P0001');
  end;
  perform pg_temp.check('the refused check-in changed nothing', (select status from reservations where id = v_r1) = 'confirmed');

  -- Reception cannot use the manager override
  begin
    perform check_in_reservation(v_r1, null, null, null, null, null, 'Guest left card in car');
    perform pg_temp.check('reception cannot check in with no ID', false);
  exception when others then
    perform pg_temp.check('reception cannot check in with no ID', sqlstate = 'P0001');
  end;

  -- 3. With a Ghana Card: checked in, ID stored, register row written, phone added
  v_r := check_in_reservation(v_r1, 'ghana_card', 'GHA1234567890', null, '+233 24 555 0000', 'Accra, East Legon', null);
  perform pg_temp.check('check-in with a Ghana Card works', (v_r->>'changed')::boolean
    and (select status from reservations where id = v_r1) = 'checked_in');
  perform pg_temp.check('ID stored, masked and Ghanaian by default',
    (select id_number = 'GHA-123456789-0' and id_masked = 'GHA-•••••••89-0' and nationality = 'Ghanaian'
       from guest_identity where guest_id = v_g1));
  perform pg_temp.check('missing phone was added', (select phone from guests where id = v_g1) = '+233 24 555 0000');
  perform pg_temp.check('register snapshot written',
    (select count(*) from guest_register where reservation_id = v_r1 and id_number = 'GHA-123456789-0' and unit_name = 'DRY-911') = 1);
  perform pg_temp.check('a folio was opened', exists (select 1 from folios where reservation_id = v_r1));

  -- Same guest later: ID on file is reused, nothing typed
  update reservations set status = 'checked_out' where id = v_r1;
  update units set status = 'ready' where id = v_u3;
  v_r := check_in_reservation(v_r3);
  perform pg_temp.check('a returning guest with an ID on file needs nothing typed', (v_r->>'id_on_file')::boolean);

  -- 4. Manager override with a reason, flagged
  perform pg_temp.act_as(v_mgr);
  begin
    perform check_in_reservation(v_r2, null, null, null, null, null, 'no');
    perform pg_temp.check('override needs a real reason', false);
  exception when others then
    perform pg_temp.check('override needs a real reason', sqlstate = 'P0001');
  end;
  v_r := check_in_reservation(v_r2, null, null, 'Nigerian', null, null, 'Passport with the embassy, copy tomorrow');
  perform pg_temp.check('manager checks in without ID, flagged', (v_r->>'no_id_override')::boolean
    and (select no_id_reason is not null and id_number is null from guest_register where reservation_id = v_r2));
  perform pg_temp.check('a repeat check-in is a safe no-op', not (check_in_reservation(v_r2)->>'changed')::boolean);

  -- 5. Who can read what
  execute 'set local role authenticated';
  perform pg_temp.act_as(v_rec);
  begin
    select id_number into v_txt from guest_identity where guest_id = v_g1;
    perform pg_temp.check('reception cannot select the full number column', false);
  exception when others then
    perform pg_temp.check('reception cannot select the full number column', sqlstate = '42501');
  end;
  select id_masked into v_txt from guest_identity where guest_id = v_g1;
  perform pg_temp.check('reception reads the masked number', v_txt = 'GHA-•••••••89-0');
  select count(*) into v_n from guest_register;
  perform pg_temp.check('reception cannot read the register table', v_n = 0);

  perform pg_temp.act_as(v_hk);
  select count(*) into v_n from guest_identity;
  perform pg_temp.check('housekeeping sees no ID rows', v_n = 0);
  perform pg_temp.act_as(v_fin);
  select count(*) into v_n from guest_identity;
  perform pg_temp.check('finance sees no ID rows', v_n = 0);
  begin
    insert into guest_identity (guest_id, id_type, id_number, id_masked) values (v_g2, 'other', 'XYZ123', '•••123');
    perform pg_temp.check('browser cannot write IDs', false);
  exception when others then
    perform pg_temp.check('browser cannot write IDs', sqlstate = '42501');
  end;
  execute 'reset role';

  -- reveal: reception yes (audited), housekeeping no
  perform pg_temp.act_as(v_rec);
  v_r := reveal_guest_id(v_g1);
  perform pg_temp.check('reception can reveal the full number', v_r->>'id_number' = 'GHA-123456789-0');
  perform pg_temp.check('the reveal is in the audit log',
    exists (select 1 from audit_log where table_name = 'guest_id_view' and row_id = v_g1::text and actor_id = v_rec));
  perform pg_temp.act_as(v_hk);
  begin
    perform reveal_guest_id(v_g1);
    perform pg_temp.check('housekeeping cannot reveal', false);
  exception when others then
    perform pg_temp.check('housekeeping cannot reveal', sqlstate = '42501');
  end;

  -- 6. The register report
  perform pg_temp.act_as(v_rec);
  begin
    perform * from guest_register_report(current_date, current_date, false);
    perform pg_temp.check('reception cannot open the register', false);
  exception when others then
    perform pg_temp.check('reception cannot open the register', sqlstate = '42501');
  end;
  perform pg_temp.act_as(v_owner);
  select count(*) into v_n from guest_register_report(current_date, current_date, false)
   where guest_name like '%Dryrun' and (id_number is null or id_number like '%•%');
  perform pg_temp.check('owner sees today''s check-ins, masked (' || v_n || ')', v_n = 3);
  select count(*) into v_n from guest_register_report(current_date, current_date, true) where id_number = 'GHA-123456789-0';
  perform pg_temp.check('full register shows full numbers', v_n = 2);
  perform pg_temp.check('printing full numbers is audited',
    exists (select 1 from audit_log where table_name = 'guest_id_view' and actor_id = v_owner and new_data->>'event' = 'printed_register'));

  -- 7. The audit log never holds a full number
  select count(*) into v_n from audit_log
   where table_name in ('guest_identity', 'guest_register') and (coalesce(new_data::text, '') || coalesce(old_data::text, '')) like '%123456789%';
  perform pg_temp.check('no full ID number in the audit log', v_n = 0);
  select count(*) into v_n from audit_log where table_name in ('guest_identity', 'guest_register') and at >= now() - interval '1 minute';
  perform pg_temp.check('ID changes are still audited (' || v_n || ')', v_n >= 4);
end $$;

-- The results, as rows (the last row counts the failures)
select n, result, check_name from dryrun_results
union all
select 9999, case when count(*) filter (where result = 'FAIL') = 0 and count(*) > 0 then 'ALL PASS' else 'FAILURES' end,
       count(*) filter (where result = 'FAIL') || ' failed of ' || count(*)
  from dryrun_results
order by n;

rollback;
