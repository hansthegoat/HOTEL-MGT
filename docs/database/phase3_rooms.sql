-- Phase 3: add, edit and retire rooms from the app.  NOT YET APPLIED (dry-run only).
-- Requires phase1_roles_and_audit.sql (audit trigger, has_staff_role), phase1_two_step.sql and
-- phase3_lockdown.sql (which removes direct UPDATE on units). One transaction. Safe to re-run.
--
-- WHY: the live database held a single room (Room 201) and the app had no screen to add or edit
-- rooms. The owner has 11 rooms and wants to write their descriptions.
--
-- WHAT THIS DOES
--   * New columns on units: description, beds, amenities (list of short keys such as wifi, ac, tv),
--     sort_order, active (retire instead of delete), retired_reason.
--   * Three functions, owner and manager only (two-step session, aal2, as has_staff_role already
--     requires): create_unit, update_unit, set_unit_active. Messages for people use SQLSTATE
--     P0001 (the app shows the text as written); 42501 = not allowed.
--   * Room names are unique inside the property (ignoring capitals and spaces at the ends).
--   * A rate change is allowed for owner and manager and is audited old -> new by the existing
--     audit_row trigger on units (audit_log.old_data / new_data hold the whole row, rate included).
--     It never touches charges already posted: the night audit posts each night from units.rate at
--     the time it runs, so only nights not yet audited use the new rate.
--   * A room cannot be retired while a guest is in it or while it has a current or future booking.
--     A retired room keeps its history; nothing is ever deleted. A trigger on reservations refuses
--     new bookings (and moving a booking) onto a retired room, so walk-ins and bookings cannot use it.
--   * DROPS the "Managers add units" INSERT policy and the INSERT privilege: from now on rooms are
--     created only through create_unit.
--
-- !!! ORDER OF ROLL-OUT !!!
--   1. Ship the app build that has the Rooms screens (it calls these functions).
--   2. Run phase3_lockdown.sql if it has not been run.
--   3. Run this file. Running it while an OLD app build is open makes nothing break: the old build
--      never added rooms. But the new screens say "Adding and editing rooms is not switched on yet"
--      until this file has been run.

begin;

-- 1. Columns -------------------------------------------------------------------------------------------
alter table public.units
  add column if not exists description    text,
  add column if not exists beds           text,
  add column if not exists amenities      text[]  not null default '{}',
  add column if not exists sort_order     integer,
  add column if not exists active         boolean not null default true,
  add column if not exists retired_reason text;

-- Existing rooms keep today's order (by name).
update public.units u
   set sort_order = r.rn
  from (select id, row_number() over (partition by property_id order by name) as rn
          from public.units) r
 where u.id = r.id and u.sort_order is null;

-- Two rooms with the same name in one property are never allowed.
create unique index if not exists units_property_name_unique
  on public.units (property_id, lower(btrim(name)));

-- 2. Shared checks (internal) ---------------------------------------------------------------------------
create or replace function public.room_actor() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only the owner or a manager can add or change rooms' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- Raises a plain P0001 message for the first thing that is wrong.
create or replace function public.room_validate(
  p_name text, p_type text, p_rate numeric, p_floor integer, p_capacity integer,
  p_beds text, p_description text, p_amenities text[]
) returns void
language plpgsql immutable set search_path = public as $$
declare a text;
begin
  if nullif(btrim(coalesce(p_name, '')), '') is null then
    raise exception 'Give the room a name' using errcode = 'P0001';
  end if;
  if length(btrim(p_name)) > 60 then
    raise exception 'The room name is too long (60 letters at most)' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_type, '')), '') is null then
    raise exception 'Choose or type the kind of room' using errcode = 'P0001';
  end if;
  if length(btrim(p_type)) > 40 then
    raise exception 'The room type is too long (40 letters at most)' using errcode = 'P0001';
  end if;
  if p_rate is null or p_rate <= 0 then
    raise exception 'The nightly rate must be more than 0' using errcode = 'P0001';
  end if;
  if p_rate > 100000 then
    raise exception 'That nightly rate looks too high. Check the amount' using errcode = 'P0001';
  end if;
  if p_floor is null or p_floor < -5 or p_floor > 100 then
    raise exception 'Floor must be between -5 and 100' using errcode = 'P0001';
  end if;
  if p_capacity is null or p_capacity < 1 or p_capacity > 20 then
    raise exception 'The room must sleep between 1 and 20 people' using errcode = 'P0001';
  end if;
  if length(coalesce(p_beds, '')) > 80 then
    raise exception 'The beds text is too long (80 letters at most)' using errcode = 'P0001';
  end if;
  if length(coalesce(p_description, '')) > 1000 then
    raise exception 'The description is too long (1000 letters at most)' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_amenities), 0) > 30 then
    raise exception 'Too many amenities picked' using errcode = 'P0001';
  end if;
  foreach a in array coalesce(p_amenities, '{}'::text[]) loop
    if a is null or a !~ '^[a-z0-9_]{1,30}$' then
      raise exception 'An amenity was not understood. Pick them from the list' using errcode = 'P0001';
    end if;
  end loop;
end $$;

revoke execute on function public.room_actor() from public, anon, authenticated;
revoke execute on function public.room_validate(text, text, numeric, integer, integer, text, text, text[]) from public, anon, authenticated;

-- 3. Add a room ---------------------------------------------------------------------------------------------------
create or replace function public.create_unit(
  p_name text,
  p_type text,
  p_rate numeric,
  p_floor integer default 1,
  p_capacity integer default 2,
  p_beds text default null,
  p_description text default null,
  p_amenities text[] default '{}'
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := public.room_actor();
  v_property uuid;
  v_name     text := btrim(coalesce(p_name, ''));
  u          public.units;
begin
  perform public.room_validate(p_name, p_type, p_rate, p_floor, p_capacity, p_beds, p_description, p_amenities);

  select coalesce(s.property_id, (select p.id from public.properties p order by p.created_at limit 1))
    into v_property from public.staff s where s.id = v_uid;
  if v_property is null then
    raise exception 'No property is set up' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.units x where x.property_id = v_property and lower(btrim(x.name)) = lower(v_name)) then
    raise exception 'There is already a room called "%". Use a different name', v_name using errcode = 'P0001';
  end if;

  insert into public.units (property_id, name, type, status, rate, floor, capacity, beds, description,
                            amenities, sort_order, active)
  values (v_property, v_name, btrim(p_type), 'ready', round(p_rate, 2), p_floor, p_capacity,
          nullif(btrim(coalesce(p_beds, '')), ''), nullif(btrim(coalesce(p_description, '')), ''),
          (select coalesce(array_agg(distinct a order by a), '{}') from unnest(coalesce(p_amenities, '{}')) a),
          (select coalesce(max(x.sort_order), 0) + 1 from public.units x where x.property_id = v_property),
          true)
  returning * into u;

  return json_build_object('unit_id', u.id, 'name', u.name, 'created', true);
end $$;

-- 4. Edit a room ----------------------------------------------------------------------------------------------------
-- Sends the whole form. Status, keys and blocks are not changed here (they have their own functions).
create or replace function public.update_unit(
  p_id uuid,
  p_name text,
  p_type text,
  p_rate numeric,
  p_floor integer,
  p_capacity integer,
  p_beds text default null,
  p_description text default null,
  p_amenities text[] default '{}'
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.room_actor();
  v_name text := btrim(coalesce(p_name, ''));
  v_beds text := nullif(btrim(coalesce(p_beds, '')), '');
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
  v_am   text[];
  u      public.units;
begin
  perform public.room_validate(p_name, p_type, p_rate, p_floor, p_capacity, p_beds, p_description, p_amenities);
  v_am := (select coalesce(array_agg(distinct a order by a), '{}') from unnest(coalesce(p_amenities, '{}')) a);

  select * into u from public.units where id = p_id for update;
  if u.id is null then raise exception 'Room not found' using errcode = 'P0001'; end if;

  if exists (select 1 from public.units x
              where x.property_id = u.property_id and x.id <> u.id
                and lower(btrim(x.name)) = lower(v_name)) then
    raise exception 'There is already a room called "%". Use a different name', v_name using errcode = 'P0001';
  end if;

  if u.name = v_name and u.type = btrim(p_type) and u.rate is not distinct from round(p_rate, 2)
     and u.floor = p_floor and u.capacity = p_capacity
     and u.beds is not distinct from v_beds and u.description is not distinct from v_desc
     and u.amenities = v_am then
    return json_build_object('unit_id', u.id, 'changed', false, 'old_rate', u.rate, 'new_rate', u.rate);
  end if;

  -- audit_row (trigger on units) records the whole old and new row, so the rate change old -> new
  -- and who made it are in audit_log. Charges already posted are not touched.
  update public.units
     set name = v_name, type = btrim(p_type), rate = round(p_rate, 2), floor = p_floor,
         capacity = p_capacity, beds = v_beds, description = v_desc, amenities = v_am
   where id = u.id;

  return json_build_object('unit_id', u.id, 'changed', true,
                           'old_rate', u.rate, 'new_rate', round(p_rate, 2));
end $$;

-- 5. Retire or bring back a room -----------------------------------------------------------------------------------
create or replace function public.set_unit_active(p_id uuid, p_active boolean, p_reason text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := public.room_actor();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_today  date;
  u        public.units;
begin
  select * into u from public.units where id = p_id for update;
  if u.id is null then raise exception 'Room not found' using errcode = 'P0001'; end if;
  if p_active is null then raise exception 'Say whether the room is in use' using errcode = 'P0001'; end if;
  if u.active = p_active then
    return json_build_object('unit_id', u.id, 'active', u.active, 'changed', false);
  end if;

  if not p_active then
    if v_reason is null or length(v_reason) < 3 then
      raise exception 'Say why the room is going out of use' using errcode = 'P0001';
    end if;
    select (now() at time zone coalesce((select p.timezone from public.properties p where p.id = u.property_id), 'Africa/Accra'))::date
      into v_today;
    if u.status = 'occupied'
       or exists (select 1 from public.reservations r where r.unit_id = u.id and r.status = 'checked_in') then
      raise exception 'A guest is in % right now. Check them out first', u.name using errcode = 'P0001';
    end if;
    if exists (select 1 from public.reservations r
                where r.unit_id = u.id and r.status = 'confirmed' and r.check_out > v_today) then
      raise exception '% has a booking that has not finished. Move or cancel it first', u.name using errcode = 'P0001';
    end if;
  end if;

  update public.units
     set active = p_active,
         retired_reason = case when p_active then null else v_reason end
   where id = u.id;

  return json_build_object('unit_id', u.id, 'active', p_active, 'changed', true);
end $$;

-- 6. No booking on a retired room ---------------------------------------------------------------------------------
create or replace function public.reservation_unit_in_use() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_active boolean; v_name text;
begin
  select active, name into v_active, v_name from public.units where id = new.unit_id;
  if v_active is false then
    raise exception '% is not in use, so it cannot be booked', v_name using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists reservation_unit_in_use on public.reservations;
create trigger reservation_unit_in_use before insert or update of unit_id on public.reservations
  for each row execute function public.reservation_unit_in_use();

-- 7. Who may do what -------------------------------------------------------------------------------------------------
-- Rooms are created only through create_unit: no direct INSERT from the browser any more.
drop policy if exists "Managers add units" on public.units;
revoke insert on public.units from authenticated;

revoke execute on function public.reservation_unit_in_use() from public, anon, authenticated;
revoke execute on function public.create_unit(text, text, numeric, integer, integer, text, text, text[]) from public, anon;
revoke execute on function public.update_unit(uuid, text, text, numeric, integer, integer, text, text, text[]) from public, anon;
revoke execute on function public.set_unit_active(uuid, boolean, text) from public, anon;
grant execute on function public.create_unit(text, text, numeric, integer, integer, text, text, text[]) to authenticated;
grant execute on function public.update_unit(uuid, text, text, numeric, integer, integer, text, text, text[]) to authenticated;
grant execute on function public.set_unit_active(uuid, boolean, text) to authenticated;

commit;
