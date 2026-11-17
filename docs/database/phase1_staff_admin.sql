-- Phase 1: staff invitations and removal.
-- * staff.active: a removed person keeps their history (audit log, names on records) but loses
--   every permission at once, even while an old session is still open.
-- * create_staff_profile / set_staff_active: owner-only, called by the staff-admin Edge Function
--   with the OWNER's session, so the audit log records the owner as the actor.
-- Requires phase1_roles_and_audit.sql and phase1_two_step.sql. Safe to re-run.

begin;

alter table public.staff add column if not exists active boolean not null default true;

-- Permissions now require an active staff record (two-step rule unchanged)
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where id = auth.uid() and active);
$$;

create or replace function public.has_staff_role(roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.staff s, unnest(s.roles) as held(role)
    where s.id = auth.uid()
      and s.active
      and held.role = any (has_staff_role.roles)
      and (
        held.role not in ('owner', 'manager', 'finance')
        or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      )
  );
$$;

-- Owner creates the staff record for a person the Edge Function has just invited
create or replace function public.create_staff_profile(
  p_id uuid,
  p_full_name text,
  p_roles public.staff_role[]
) returns public.staff
language plpgsql security definer set search_path = public as $$
declare
  v public.staff;
  v_name text := trim(coalesce(p_full_name, ''));
begin
  if not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can add staff' using errcode = '42501';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Enter the person''s full name' using errcode = '22023';
  end if;
  if p_roles is null or cardinality(p_roles) = 0 then
    raise exception 'Choose at least one role' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_id) then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;

  insert into staff (id, property_id, full_name, role, roles, active)
  values (
    p_id,
    coalesce((select property_id from staff where id = auth.uid()), (select id from properties limit 1)),
    v_name,
    p_roles[1],          -- replaced by the primary-role trigger
    p_roles,
    true
  )
  returning * into v;
  return v;
end $$;

-- Owner removes or restores someone's access (never their own)
create or replace function public.set_staff_active(p_id uuid, p_active boolean)
returns public.staff
language plpgsql security definer set search_path = public as $$
declare v public.staff;
begin
  if not public.has_staff_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can change staff access' using errcode = '42501';
  end if;
  if p_id = auth.uid() then
    raise exception 'You cannot remove your own access' using errcode = '22023';
  end if;
  update staff set active = p_active where id = p_id returning * into v;
  if v.id is null then
    raise exception 'Staff member not found' using errcode = 'P0002';
  end if;
  return v;
end $$;

revoke execute on function public.create_staff_profile(uuid, text, public.staff_role[]) from public, anon;
revoke execute on function public.set_staff_active(uuid, boolean) from public, anon;
grant  execute on function public.create_staff_profile(uuid, text, public.staff_role[]) to authenticated;
grant  execute on function public.set_staff_active(uuid, boolean) to authenticated;

commit;
