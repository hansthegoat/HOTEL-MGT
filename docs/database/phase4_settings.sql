-- NOT APPLIED. Phase 4: the Settings screen (inn details, room prices) and the Staff screen fixes.
-- The owner approves before this runs. Test first with phase4_settings.dryrun.sql (it rolls back).
--
-- Run AFTER: phase1_roles_and_audit, phase1_two_step, phase1_staff_admin, phase3_lockdown, phase3_rooms.
-- One transaction. Safe to re-run. No money moves in this script.
--
-- WHAT IT DOES
--   1. Inn details on public.properties: descriptor, phones (list), email, address, check-in and check-out time.
--      These are the single source for receipts and emails (read them with service role, or as any active staff
--      member through the existing "Staff can view properties" policy).
--   2. set_inn_details(...): OWNER only (two-step session). Validates every field and saves them in one go.
--      The audit_row trigger on properties records the whole old and new row (who, when, before, after).
--      Direct UPDATE on properties from the browser is revoked: this function is the only way in.
--   3. set_room_type_rate(type, rate, expected_rate): OWNER or MANAGER (room_actor). Sets the nightly rate of every
--      room in use of one type ("Deluxe Room"). Each room's change is audited by the audit_row trigger on units.
--      If expected_rate is given and any of those rooms no longer has that rate, nothing changes and the person is
--      told to look again (someone else changed it while the read-back was on screen). Charges already posted are
--      never touched: the night audit posts each night from units.rate when it runs, so the new rate applies from
--      tonight's audit. Retired rooms are left alone. No seasonal pricing.
--   4. set_staff_roles(...) (replaces the phase 1 version, same signature and return):
--        * "at least one owner" now counts ACTIVE owners only (a removed owner cannot sign in, so they do not count);
--        * you cannot take the Owner role away from yourself (ask another owner), so nobody locks themselves out;
--        * messages for people use SQLSTATE P0001 (the app shows the text as written).
--   5. set_staff_active(...) (replaces the phase 1 version, same signature and return): also refuses to remove the
--      last active owner (belt and braces: the caller is an owner and cannot remove themselves already).
--   6. audit_staff_event(staff_id, event): OWNER only. The staff-admin Edge Function calls it with the owner's own
--      session after things that do not change a table row: an invitation sent again ('invite_resent') and a
--      two-step reset ('two_step_reset'). Written to audit_log as table 'staff_admin' so the audit page shows them.
--   7. OPTIONAL brand facts (section 7, marked): fills the inn name, descriptor and phone numbers from the brand board
--      (PRODUCT.md) ONLY where they are still the placeholder or empty. Remove that section if the owner prefers to
--      type them on the Settings screen.

begin;

-- 1. Columns ---------------------------------------------------------------------------------------------------------
alter table public.properties
  add column if not exists descriptor     text,
  add column if not exists phones         text[] not null default '{}',
  add column if not exists email          text,
  add column if not exists address        text,
  add column if not exists check_in_time  time,
  add column if not exists check_out_time time;

-- 2. Inn details -----------------------------------------------------------------------------------------------------
create or replace function public.set_inn_details(
  p_name text,
  p_descriptor text,
  p_phones text[],
  p_email text,
  p_address text,
  p_check_in time,
  p_check_out time
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name    text := btrim(coalesce(p_name, ''));
  v_desc    text := nullif(btrim(coalesce(p_descriptor, '')), '');
  v_email   text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_address text := nullif(btrim(coalesce(p_address, '')), '');
  v_phones  text[] := '{}';
  v_phone   text;
  v_prop    public.properties;
begin
  if not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can change the inn details' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'Give the inn a name' using errcode = 'P0001';
  end if;
  if length(v_name) > 80 then
    raise exception 'The inn name is too long (80 letters at most)' using errcode = 'P0001';
  end if;
  if length(coalesce(v_desc, '')) > 120 then
    raise exception 'The short description is too long (120 letters at most)' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_phones), 0) > 4 then
    raise exception 'Four phone numbers at most' using errcode = 'P0001';
  end if;
  foreach v_phone in array coalesce(p_phones, '{}'::text[]) loop
    v_phone := btrim(coalesce(v_phone, ''));
    continue when v_phone = '';
    if v_phone !~ '^\+?[0-9 ]{9,20}$' or length(regexp_replace(v_phone, '[^0-9]', '', 'g')) < 9 then
      raise exception 'The phone number "%" does not look right. Use digits only, like 0543471797', v_phone using errcode = 'P0001';
    end if;
    if not v_phone = any(v_phones) then
      v_phones := v_phones || v_phone;
    end if;
  end loop;
  if v_email is not null and (v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' or length(v_email) > 120) then
    raise exception 'The email address does not look right' using errcode = 'P0001';
  end if;
  if length(coalesce(v_address, '')) > 300 then
    raise exception 'The address is too long (300 letters at most)' using errcode = 'P0001';
  end if;
  if (p_check_in is null) <> (p_check_out is null) then
    raise exception 'Give both the check-in and the check-out time, or neither' using errcode = 'P0001';
  end if;

  select * into v_prop from public.properties
   where id = coalesce((select s.property_id from public.staff s where s.id = auth.uid()),
                       (select p.id from public.properties p order by p.created_at limit 1))
   for update;
  if v_prop.id is null then
    raise exception 'The inn record was not found' using errcode = 'P0001';
  end if;

  if v_prop.name = v_name and v_prop.descriptor is not distinct from v_desc and v_prop.phones = v_phones
     and v_prop.email is not distinct from v_email and v_prop.address is not distinct from v_address
     and v_prop.check_in_time is not distinct from p_check_in and v_prop.check_out_time is not distinct from p_check_out then
    return json_build_object('property_id', v_prop.id, 'changed', false);
  end if;

  -- audit_row (trigger on properties) records the whole old and new row and who changed it.
  update public.properties
     set name = v_name, descriptor = v_desc, phones = v_phones, email = v_email, address = v_address,
         check_in_time = p_check_in, check_out_time = p_check_out
   where id = v_prop.id;

  return json_build_object('property_id', v_prop.id, 'changed', true);
end $$;

-- 3. Room prices, one room type at a time ----------------------------------------------------------------------------
create or replace function public.set_room_type_rate(p_type text, p_rate numeric, p_expected_rate numeric default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := public.room_actor();
  v_type  text := btrim(coalesce(p_type, ''));
  v_rate  numeric := round(p_rate, 2);
  v_prop  uuid;
  v_count integer;
  v_min   numeric;
  v_max   numeric;
begin
  if v_type = '' then
    raise exception 'Choose the kind of room' using errcode = 'P0001';
  end if;
  if p_rate is null or p_rate <= 0 then
    raise exception 'The nightly rate must be more than 0' using errcode = 'P0001';
  end if;
  if p_rate <> v_rate then
    raise exception 'Use at most two numbers after the point' using errcode = 'P0001';
  end if;
  if p_rate > 100000 then
    raise exception 'That nightly rate looks too high. Check the amount' using errcode = 'P0001';
  end if;

  v_prop := coalesce((select s.property_id from public.staff s where s.id = v_uid),
                     (select p.id from public.properties p order by p.created_at limit 1));

  -- Lock the rooms so two people changing the same price cannot cross over.
  perform 1 from public.units u
   where u.property_id = v_prop and btrim(u.type) = v_type and u.active
   for update;

  select count(*), min(u.rate), max(u.rate) into v_count, v_min, v_max
    from public.units u
   where u.property_id = v_prop and btrim(u.type) = v_type and u.active;

  if v_count = 0 then
    raise exception 'There are no rooms in use of the kind "%"', v_type using errcode = 'P0001';
  end if;
  if p_expected_rate is not null and (v_min is distinct from round(p_expected_rate, 2) or v_max is distinct from round(p_expected_rate, 2)) then
    raise exception 'Someone changed this price while you were looking. Nothing was saved. Look at it again' using errcode = 'P0001';
  end if;
  if v_min = v_rate and v_max = v_rate then
    return json_build_object('type', v_type, 'rooms', v_count, 'changed', false, 'old_min', v_min, 'old_max', v_max, 'new_rate', v_rate);
  end if;

  -- audit_row (trigger on units) records each room's old and new rate and who changed it.
  update public.units u
     set rate = v_rate
   where u.property_id = v_prop and btrim(u.type) = v_type and u.active
     and u.rate is distinct from v_rate;

  return json_build_object('type', v_type, 'rooms', v_count, 'changed', true, 'old_min', v_min, 'old_max', v_max, 'new_rate', v_rate);
end $$;

-- 4. Roles: active owners only, never your own Owner role -------------------------------------------------------------
create or replace function public.set_staff_roles(p_staff_id uuid, p_roles public.staff_role[])
returns public.staff
language plpgsql
security definer
set search_path = public
as $$
declare v public.staff;
begin
  if not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can change staff roles' using errcode = '42501';
  end if;
  if p_roles is null or cardinality(p_roles) = 0 then
    raise exception 'A staff member needs at least one role' using errcode = 'P0001';
  end if;
  select * into v from public.staff where id = p_staff_id for update;
  if v.id is null then
    raise exception 'Staff member not found' using errcode = 'P0001';
  end if;
  if 'owner' = any(v.roles) and not ('owner' = any(p_roles)) then
    if p_staff_id = auth.uid() then
      raise exception 'You cannot take the Owner role away from yourself. Ask another owner' using errcode = 'P0001';
    end if;
    if v.active and (select count(*) from public.staff where active and 'owner' = any(roles) and id <> p_staff_id) = 0 then
      raise exception 'There must always be at least one owner who can sign in' using errcode = 'P0001';
    end if;
  end if;
  update public.staff set roles = p_roles where id = p_staff_id returning * into v;
  return v;
end $$;

-- 5. Access: never yourself, never the last owner ---------------------------------------------------------------------
create or replace function public.set_staff_active(p_id uuid, p_active boolean)
returns public.staff
language plpgsql
security definer
set search_path = public
as $$
declare v public.staff;
begin
  if not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can change staff access' using errcode = '42501';
  end if;
  if p_id = auth.uid() then
    raise exception 'You cannot remove your own access' using errcode = 'P0001';
  end if;
  select * into v from public.staff where id = p_id for update;
  if v.id is null then
    raise exception 'Staff member not found' using errcode = 'P0001';
  end if;
  if not p_active and v.active and 'owner' = any(v.roles)
     and (select count(*) from public.staff where active and 'owner' = any(roles) and id <> p_id) = 0 then
    raise exception 'There must always be at least one owner who can sign in' using errcode = 'P0001';
  end if;
  update public.staff set active = p_active where id = p_id returning * into v;
  return v;
end $$;

-- 6. Audit entries for staff actions that change no table row ---------------------------------------------------------
create or replace function public.audit_staff_event(p_staff_id uuid, p_event text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_name text;
begin
  if not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can do this' using errcode = '42501';
  end if;
  if p_event not in ('invite_resent', 'two_step_reset') then
    raise exception 'Unknown staff event' using errcode = 'P0001';
  end if;
  select full_name into v_name from public.staff where id = p_staff_id;
  if v_name is null then
    raise exception 'Staff member not found' using errcode = 'P0001';
  end if;
  insert into public.audit_log (actor_id, actor_name, action, table_name, row_id, new_data)
  values (auth.uid(), (select full_name from public.staff where id = auth.uid()), 'update', 'staff_admin',
          p_staff_id::text, jsonb_build_object('event', p_event, 'full_name', v_name));
end $$;

-- 7. OPTIONAL brand facts from PRODUCT.md (only where still placeholder or empty) -------------------------------------
update public.properties set name = 'Megalos Charis Inn' where name = 'Serene Court';
update public.properties set descriptor = 'Apartment and rooms for short stay and walk-ins' where descriptor is null;
update public.properties set phones = array['0543471797', '0506737743', '0302462311'] where phones = '{}';

-- 8. Who may do what -------------------------------------------------------------------------------------------------
-- Inn details change only through set_inn_details (validated, owner only).
revoke update on public.properties from authenticated;

revoke execute on function public.set_inn_details(text, text, text[], text, text, time, time) from public, anon;
revoke execute on function public.set_room_type_rate(text, numeric, numeric) from public, anon;
revoke execute on function public.set_staff_roles(uuid, public.staff_role[]) from public, anon;
revoke execute on function public.set_staff_active(uuid, boolean) from public, anon;
revoke execute on function public.audit_staff_event(uuid, text) from public, anon;
grant execute on function public.set_inn_details(text, text, text[], text, text, time, time) to authenticated;
grant execute on function public.set_room_type_rate(text, numeric, numeric) to authenticated;
grant execute on function public.set_staff_roles(uuid, public.staff_role[]) to authenticated;
grant execute on function public.set_staff_active(uuid, boolean) to authenticated;
grant execute on function public.audit_staff_event(uuid, text) to authenticated;

commit;
