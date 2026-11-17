-- Phase 1: multiple roles per person, least-privilege table access, permanent audit log.
-- Requires security_hardening.sql. Runs as one transaction. Safe to re-run.
--
-- Rules enforced here:
--   * A staff member can hold several roles (staff.roles); staff.role is kept as their
--     highest-privilege role for older code.
--   * Nothing can be deleted by any app user.
--   * Money tables (payments, folios, charges) and reservation balances/statuses change only
--     through the SECURITY DEFINER functions (check-in, checkout, confirm payment, night audit).
--   * Every insert/update on business tables is written to audit_log, which nobody can edit.

begin;

-- 1. Several roles per person ------------------------------------------------------------
alter table public.staff add column if not exists roles public.staff_role[] not null default '{}';
update public.staff set roles = array[role] where cardinality(roles) = 0;

alter table public.staff drop constraint if exists staff_roles_not_empty;
alter table public.staff add constraint staff_roles_not_empty check (cardinality(roles) > 0);

-- Keep staff.role = highest-privilege role, for code that still reads one role
create or replace function public.staff_primary_role() returns trigger
language plpgsql as $$
begin
  new.roles := (select array_agg(distinct r) from unnest(new.roles) r);
  new.role := case
    when 'owner'        = any(new.roles) then 'owner'
    when 'manager'      = any(new.roles) then 'manager'
    when 'finance'      = any(new.roles) then 'finance'
    when 'reception'    = any(new.roles) then 'reception'
    when 'maintenance'  = any(new.roles) then 'maintenance'
    else 'housekeeping'
  end::public.staff_role;
  return new;
end $$;

drop trigger if exists staff_primary_role on public.staff;
create trigger staff_primary_role before insert or update of roles on public.staff
  for each row execute function public.staff_primary_role();

-- has_staff_role now checks ANY of the person's roles (same signature: existing functions keep working)
create or replace function public.has_staff_role(roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff s where s.id = auth.uid() and s.roles && has_staff_role.roles);
$$;

-- Owner-only: change someone's roles. The last owner cannot remove their own owner role.
create or replace function public.set_staff_roles(p_staff_id uuid, p_roles public.staff_role[])
returns public.staff
language plpgsql security definer set search_path = public as $$
declare v public.staff;
begin
  if not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can change staff roles' using errcode = '42501';
  end if;
  if p_roles is null or cardinality(p_roles) = 0 then
    raise exception 'A staff member needs at least one role' using errcode = '22023';
  end if;
  if not ('owner' = any(p_roles))
     and exists (select 1 from staff where id = p_staff_id and 'owner' = any(roles))
     and (select count(*) from staff where 'owner' = any(roles)) <= 1 then
    raise exception 'There must always be at least one owner' using errcode = '22023';
  end if;
  update staff set roles = p_roles where id = p_staff_id returning * into v;
  if v.id is null then
    raise exception 'Staff member not found' using errcode = 'P0002';
  end if;
  return v;
end $$;
revoke execute on function public.set_staff_roles(uuid, public.staff_role[]) from public, anon;
grant  execute on function public.set_staff_roles(uuid, public.staff_role[]) to authenticated;

-- 2. Table access: least privilege, no deletes, money only through functions -------------
-- Drop the old broad "manage" (ALL = incl. DELETE) policies
drop policy if exists "Staff can manage charges"      on public.charges;
drop policy if exists "Staff can manage finance"      on public.folios;
drop policy if exists "Housekeepers can update tasks" on public.housekeeping_tasks;
drop policy if exists "Managers can manage all tasks" on public.housekeeping_tasks;
drop policy if exists "Managers can run audits"       on public.night_audits;
drop policy if exists "Staff can manage payments"     on public.payments;
drop policy if exists "Staff can manage reservations" on public.reservations;
drop policy if exists "Managers can edit units"       on public.units;
drop policy if exists "Users can view own staff profile" on public.staff;

-- (re-run safety for the policies created below)
drop policy if exists "Front office creates bookings"   on public.reservations;
drop policy if exists "Front office opens folios"       on public.folios;
drop policy if exists "Front office adds charges"       on public.charges;
drop policy if exists "Front office updates guests"     on public.guests;
drop policy if exists "Managers create tasks"           on public.housekeeping_tasks;
drop policy if exists "Housekeeping and managers update tasks" on public.housekeeping_tasks;
drop policy if exists "Managers create audits"          on public.night_audits;
drop policy if exists "Managers update audits"          on public.night_audits;
drop policy if exists "Managers add units"              on public.units;
drop policy if exists "Managers update units"           on public.units;
drop policy if exists "Owner updates property"          on public.properties;
drop policy if exists "Staff view own profile"          on public.staff;
drop policy if exists "Managers view team"              on public.staff;

-- Booking creation still inserts directly until Phase 2 moves it into a function.
-- Inserts only: no later edits to reservations, folios or charges from the app.
create policy "Front office creates bookings" on public.reservations for insert to authenticated
  with check (public.has_staff_role(array['owner','manager','reception']::public.staff_role[]));
create policy "Front office opens folios" on public.folios for insert to authenticated
  with check (public.has_staff_role(array['owner','manager','reception']::public.staff_role[]));
create policy "Front office adds charges" on public.charges for insert to authenticated
  with check (public.has_staff_role(array['owner','manager','reception']::public.staff_role[]));

-- payments: no direct insert/update/delete at all (confirm_payment and, later, the
-- payment-provider webhook are the only writers)

create policy "Front office updates guests" on public.guests for update to authenticated
  using (public.has_staff_role(array['owner','manager','reception']::public.staff_role[]))
  with check (public.has_staff_role(array['owner','manager','reception']::public.staff_role[]));

create policy "Managers create tasks" on public.housekeeping_tasks for insert to authenticated
  with check (public.has_staff_role(array['owner','manager']::public.staff_role[]));
create policy "Housekeeping and managers update tasks" on public.housekeeping_tasks for update to authenticated
  using (public.has_staff_role(array['owner','manager','housekeeping']::public.staff_role[]))
  with check (public.has_staff_role(array['owner','manager','housekeeping']::public.staff_role[]));

create policy "Managers create audits" on public.night_audits for insert to authenticated
  with check (public.has_staff_role(array['owner','manager']::public.staff_role[]));
create policy "Managers update audits" on public.night_audits for update to authenticated
  using (public.has_staff_role(array['owner','manager']::public.staff_role[]))
  with check (public.has_staff_role(array['owner','manager']::public.staff_role[]));

create policy "Managers add units" on public.units for insert to authenticated
  with check (public.has_staff_role(array['owner','manager']::public.staff_role[]));
create policy "Managers update units" on public.units for update to authenticated
  using (public.has_staff_role(array['owner','manager']::public.staff_role[]))
  with check (public.has_staff_role(array['owner','manager']::public.staff_role[]));

create policy "Owner updates property" on public.properties for update to authenticated
  using (public.has_staff_role(array['owner']::public.staff_role[]))
  with check (public.has_staff_role(array['owner']::public.staff_role[]));

-- staff: everyone sees their own row; owners and managers see the whole team.
-- No direct writes: roles change only through set_staff_roles(), accounts through the invite function.
create policy "Staff view own profile" on public.staff for select to authenticated
  using (id = auth.uid());
create policy "Managers view team" on public.staff for select to authenticated
  using (public.has_staff_role(array['owner','manager']::public.staff_role[]));

-- 3. Permanent audit log -------------------------------------------------------------------
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_name  text,
  action      text not null check (action in ('insert', 'update', 'delete')),
  table_name  text not null,
  row_id      text,
  old_data    jsonb,
  new_data    jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_row_idx on public.audit_log (table_name, row_id);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

drop policy if exists "Owner, manager and finance read the audit log" on public.audit_log;
create policy "Owner, manager and finance read the audit log" on public.audit_log for select to authenticated
  using (public.has_staff_role(array['owner','manager','finance']::public.staff_role[]));

-- Even the database owner role cannot quietly rewrite history
create or replace function public.audit_log_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'The audit log cannot be changed or deleted' using errcode = '42501';
end $$;
drop trigger if exists audit_log_immutable on public.audit_log;
create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function public.audit_log_immutable();

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  insert into audit_log (actor_id, actor_name, action, table_name, row_id, old_data, new_data)
  values (
    auth.uid(),
    (select full_name from staff where id = auth.uid()),
    lower(tg_op),
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id'),
    v_old,
    v_new
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['reservations','payments','folios','charges','units','guests','staff',
                           'maintenance_issues','housekeeping_tasks','night_audits','properties']
  loop
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

commit;
