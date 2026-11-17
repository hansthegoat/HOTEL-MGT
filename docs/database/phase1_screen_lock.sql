-- UNUSED (2026-11-17): the owner removed the PIN screen lock; sign-in stays email + password.
-- This was applied to production and is harmless (an empty staff_pins table and 5 functions
-- nothing calls). Drop them only with the owner's approval.
--
-- Phase 1: idle screen lock with a short PIN.
-- Each staff member picks a 4-6 digit PIN. After 5 idle minutes the app covers the screen and asks
-- for it. The PIN is stored only as a bcrypt hash (pgcrypto crypt/gen_salt('bf')) in a table that
-- staff cannot read; they can only call the functions below, which act on their own row.
--
--   has_pin()            -> does this person have a PIN yet?
--   set_my_pin(pin)      -> choose or change my PIN (4-6 digits)
--   verify_my_pin(pin)   -> true/false. Wrong tries are counted here, on the server.
--   pin_tries_left()     -> how many wrong tries remain (0 = signed out for good)
--   record_screen_lock() -> writes "locked" to the audit log (unlock and failures are written by verify)
--
-- Five wrong tries in a row block the PIN for 15 minutes: verify_my_pin raises SQLSTATE 'HMS02'
-- and the app signs the person out completely. A right PIN resets the count.
-- The failed-try count is committed with a normal return (false), never with a raise, so it
-- cannot be rolled back by the error.
--
-- Audit entries go to the existing audit_log (action 'update', table_name 'screen_lock').
-- Requires phase1_roles_and_audit.sql and phase1_staff_admin.sql (staff.active). Safe to re-run.

begin;

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.staff_pins (
  staff_id        uuid primary key references public.staff (id) on delete cascade,
  pin_hash        text not null,
  failed_attempts int not null default 0,
  last_failed_at  timestamptz,
  updated_at      timestamptz not null default now()
);

-- No policies, no grants: hashes are unreachable from the browser, even for the owner
alter table public.staff_pins enable row level security;
revoke all on public.staff_pins from public, anon, authenticated;

-- Internal helper: one audit line per lock / unlock / failure
create or replace function public.audit_screen_lock(p_event text, p_detail jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (actor_id, actor_name, action, table_name, row_id, new_data)
  values (
    auth.uid(),
    (select full_name from staff where id = auth.uid()),
    'update',
    'screen_lock',
    auth.uid()::text,
    jsonb_build_object('event', p_event) || coalesce(p_detail, '{}'::jsonb)
  );
end $$;
revoke execute on function public.audit_screen_lock(text, jsonb) from public, anon, authenticated;

-- Internal helper: the signed-in person must be an active staff member
create or replace function public.require_active_staff() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from staff where id = auth.uid() and active) then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
end $$;
revoke execute on function public.require_active_staff() from public, anon, authenticated;

create or replace function public.has_pin() returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_active_staff();
  return exists (select 1 from staff_pins where staff_id = auth.uid());
end $$;

create or replace function public.set_my_pin(p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.require_active_staff();
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'A PIN is 4 to 6 numbers' using errcode = '22023';
  end if;
  insert into staff_pins (staff_id, pin_hash, failed_attempts, last_failed_at, updated_at)
  values (auth.uid(), crypt(p_pin, gen_salt('bf')), 0, null, now())
  on conflict (staff_id) do update
    set pin_hash = excluded.pin_hash, failed_attempts = 0, last_failed_at = null, updated_at = now();
  perform public.audit_screen_lock('pin_set');
end $$;

create or replace function public.verify_my_pin(p_pin text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare
  v staff_pins%rowtype;
  v_ok boolean;
begin
  perform public.require_active_staff();
  select * into v from staff_pins where staff_id = auth.uid() for update;
  if not found then
    raise exception 'No PIN has been chosen' using errcode = 'P0002';
  end if;

  -- Blocked: 5 wrong tries, and the last one was under 15 minutes ago
  if v.failed_attempts >= 5 and v.last_failed_at > now() - interval '15 minutes' then
    raise exception 'Too many wrong tries' using errcode = 'HMS02';
  end if;
  -- An old block has expired: start counting again
  if v.failed_attempts >= 5 then
    v.failed_attempts := 0;
  end if;

  v_ok := p_pin is not null and v.pin_hash = crypt(p_pin, v.pin_hash);

  if v_ok then
    update staff_pins set failed_attempts = 0, last_failed_at = null where staff_id = auth.uid();
    perform public.audit_screen_lock('unlock');
    return true;
  end if;

  update staff_pins
    set failed_attempts = v.failed_attempts + 1, last_failed_at = now()
    where staff_id = auth.uid();
  perform public.audit_screen_lock(
    case when v.failed_attempts + 1 >= 5 then 'locked_out' else 'wrong_pin' end,
    jsonb_build_object('attempt', v.failed_attempts + 1)
  );
  return false;
end $$;

create or replace function public.pin_tries_left() returns int
language plpgsql stable security definer set search_path = public as $$
declare
  v staff_pins%rowtype;
begin
  perform public.require_active_staff();
  select * into v from staff_pins where staff_id = auth.uid();
  if not found then return 5; end if;
  if v.failed_attempts >= 5 and v.last_failed_at <= now() - interval '15 minutes' then return 5; end if;
  return greatest(0, 5 - v.failed_attempts);
end $$;

create or replace function public.record_screen_lock() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_active_staff();
  perform public.audit_screen_lock('lock');
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'has_pin()', 'set_my_pin(text)', 'verify_my_pin(text)', 'pin_tries_left()', 'record_screen_lock()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
