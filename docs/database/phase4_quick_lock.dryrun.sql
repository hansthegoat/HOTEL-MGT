-- DRY RUN for phase4_quick_lock.sql. Everything below runs in ONE transaction and is ROLLED BACK: nothing is kept.
-- It applies the script, creates pretend staff, and SELECTs one PASS/FAIL row per check plus a SUMMARY row at the end.
-- Every row should say PASS. Built from phase4_quick_lock.sql (its begin/commit removed) plus the tests below;
-- rebuild it if the script changes. Do not run it between 03:00 and 03:31 Ghana time (a few checks use sign-ins
-- up to 30 minutes old, which the once-a-day rule would then treat as yesterday's).

begin;

-- NOT APPLIED. Phase 4: quick lock with a PIN (owner decision 2026-11-19).
-- The owner approves before this runs. Test first with phase4_quick_lock.dryrun.sql (it rolls back).
--
-- Run AFTER: phase1_roles_and_audit, phase1_staff_admin, phase1_screen_lock (all already in production).
-- One transaction. Safe to re-run. No money moves in this script.
--
-- WHY
--   After 15 minutes with nobody touching the screen the app used to sign the person out completely, so the owner,
--   managers and finance typed their password AND the phone code many times a day. Now the app only LOCKS: the screen
--   is hidden and the person types a short PIN to carry on. The full sign-in (password, and the phone code for
--   owner / manager / finance) is needed once a day per device.
--
-- WHAT IT DOES (reuses the staff_pins table and helpers from phase1_screen_lock.sql, which were sound)
--   1. session_signed_in_at(): when THIS session last proved who the person is (password, phone code, email link),
--      read from the sign-in token's "amr" list. Token refreshes do not count.
--   2. full_sign_in_due(signed_in_at, now): THE ONCE-A-DAY RULE. A full sign-in is needed again when it is more than
--      16 hours old, or when it happened before the most recent 03:00 Ghana time (the night audit, the start of the
--      business day). Ghana is UTC+0 all year. The app runs the same rule (src/features/account/quick-lock.ts).
--   3. quick_lock_status(): what the app needs to know: has a PIN, tries left, blocked, full sign-in due.
--      If the PIN was blocked by wrong tries and this session signed in fully AFTER the last wrong try, the block is
--      cleared here (the person proved who they are again) and that is audited.
--   4. set_my_pin(pin, current_pin): choose or change MY PIN only. 4 to 6 numbers; not all the same number and not a
--      straight run (1234, 9876). Changing an existing PIN needs the current PIN, or a full sign-in in the last
--      10 minutes ("forgot my PIN": sign in again, then choose a new one). A wrong current PIN counts as a wrong try,
--      so this cannot be used to guess. Replaces the phase 1 one-argument version.
--   5. unlock_with_pin(pin): checks MY PIN on the server (never in the browser) and answers
--      {ok, tries_left, reason}. Reasons: 'wrong', 'too_many' (5 wrong tries: the app signs the person out fully and
--      the PIN stays blocked until they sign in with password + code), 'sign_in_again' (the once-a-day rule),
--      'no_pin'. Wrong tries are saved with a normal return (never a raise), so they are never rolled back.
--   6. verify_my_pin / pin_tries_left (phase 1, nothing calls them) now follow the same rules, so there is no
--      second, softer way in: a block no longer wears off by itself after 15 minutes.
--   Audit (audit_log, table 'screen_lock', one line each): pin_set, pin_changed, unlock, wrong_pin, locked_out,
--   pin_block_cleared, unlock_refused_daily.
--   Nobody can read or change another person's PIN: every function acts on auth.uid() only, and the table has no
--   grants at all.


create extension if not exists pgcrypto with schema extensions;

-- Present since phase 1; repeated so this script also works on a fresh database.
create table if not exists public.staff_pins (
  staff_id        uuid primary key references public.staff (id) on delete cascade,
  pin_hash        text not null,
  failed_attempts int not null default 0,
  last_failed_at  timestamptz,
  updated_at      timestamptz not null default now()
);
alter table public.staff_pins enable row level security;
revoke all on public.staff_pins from public, anon, authenticated;

-- Phase 1 helpers, unchanged, repeated so the script stands alone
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

create or replace function public.require_active_staff() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from staff where id = auth.uid() and active) then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
end $$;
revoke execute on function public.require_active_staff() from public, anon, authenticated;

-- 1. When this session last proved who the person is ------------------------------------------------------------------
create or replace function public.session_signed_in_at() returns timestamptz
language sql stable security definer set search_path = public as $$
  select to_timestamp(max((e ->> 'timestamp')::bigint))
  from jsonb_array_elements(
         case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end
       ) e
  where jsonb_typeof(e) = 'object'
    and e ->> 'method' in ('password', 'totp', 'otp', 'magiclink', 'recovery', 'invite', 'email/signup',
                           'sso/saml', 'oauth', 'mfa/phone', 'mfa/webauthn')
    and e ->> 'timestamp' ~ '^[0-9]{1,12}$'
$$;
revoke execute on function public.session_signed_in_at() from public, anon, authenticated;

-- 2. The once-a-day rule ----------------------------------------------------------------------------------------------
create or replace function public.full_sign_in_due(p_signed_in timestamptz, p_now timestamptz)
returns boolean
language sql stable set search_path = public as $$
  select p_signed_in is null
      or p_signed_in < p_now - interval '16 hours'
      -- the most recent 03:00 in Ghana (UTC+0, no summer time) at or before p_now
      or p_signed_in < (date_trunc('day', (p_now at time zone 'Africa/Accra') - interval '3 hours')
                        + interval '3 hours') at time zone 'Africa/Accra'
$$;
revoke execute on function public.full_sign_in_due(timestamptz, timestamptz) from public, anon;
grant execute on function public.full_sign_in_due(timestamptz, timestamptz) to authenticated;

-- Internal: a block from 5 wrong tries is lifted when this session signed in fully after the last wrong try.
-- Call with the row locked (select ... for update). Returns the row as it is now.
create or replace function public.quick_lock_clear_block(v staff_pins) returns staff_pins
language plpgsql security definer set search_path = public as $$
declare
  v_signed timestamptz := public.session_signed_in_at();
begin
  if v.failed_attempts >= 5 and v_signed is not null and v.last_failed_at is not null and v_signed > v.last_failed_at then
    update staff_pins set failed_attempts = 0, last_failed_at = null where staff_id = v.staff_id;
    perform public.audit_screen_lock('pin_block_cleared');
    v.failed_attempts := 0;
    v.last_failed_at := null;
  end if;
  return v;
end $$;
revoke execute on function public.quick_lock_clear_block(staff_pins) from public, anon, authenticated;

-- 3. Status -----------------------------------------------------------------------------------------------------------
create or replace function public.quick_lock_status() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v staff_pins%rowtype;
  v_has boolean;
begin
  perform public.require_active_staff();
  select * into v from staff_pins where staff_id = auth.uid() for update;
  v_has := found;
  if v_has then
    v := public.quick_lock_clear_block(v);
  end if;
  return jsonb_build_object(
    'has_pin', v_has,
    'tries_left', case when v_has then greatest(0, 5 - v.failed_attempts) else 5 end,
    'blocked', v_has and v.failed_attempts >= 5,
    'full_sign_in_due', public.full_sign_in_due(public.session_signed_in_at(), now())
  );
end $$;

-- Internal: a PIN people can't guess at a glance (same rule as pinProblem() in the app)
create or replace function public.pin_is_too_easy(p_pin text) returns boolean
language sql immutable set search_path = public as $$
  select p_pin ~ '^(.)\1*$'
      or position(p_pin in '0123456789') > 0
      or position(p_pin in '9876543210') > 0
$$;
revoke execute on function public.pin_is_too_easy(text) from public, anon, authenticated;

-- 4. Choose or change my PIN --------------------------------------------------------------------------------------------
drop function if exists public.set_my_pin(text);
create or replace function public.set_my_pin(p_pin text, p_current_pin text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v staff_pins%rowtype;
  v_fresh boolean := coalesce(public.session_signed_in_at() > now() - interval '10 minutes', false);
begin
  perform public.require_active_staff();
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'A PIN is 4 to 6 numbers' using errcode = 'P0001';
  end if;
  if public.pin_is_too_easy(p_pin) then
    raise exception 'That PIN is too easy to guess. Do not use the same number or numbers in a row.' using errcode = 'P0001';
  end if;

  select * into v from staff_pins where staff_id = auth.uid() for update;
  if found then
    v := public.quick_lock_clear_block(v);
    if v.failed_attempts >= 5 then
      raise exception 'Too many wrong PINs. Sign in again with your password first.' using errcode = 'P0001';
    end if;
    if not v_fresh then
      if p_current_pin is null or v.pin_hash <> crypt(p_current_pin, v.pin_hash) then
        if p_current_pin is not null then
          -- A wrong current PIN is a wrong try: this is not a way to guess
          update staff_pins set failed_attempts = v.failed_attempts + 1, last_failed_at = now() where staff_id = auth.uid();
          perform public.audit_screen_lock(
            case when v.failed_attempts + 1 >= 5 then 'locked_out' else 'wrong_pin' end,
            jsonb_build_object('attempt', v.failed_attempts + 1, 'while', 'changing_pin')
          );
          return jsonb_build_object('ok', false, 'tries_left', greatest(0, 4 - v.failed_attempts),
                                    'reason', case when v.failed_attempts + 1 >= 5 then 'too_many' else 'wrong' end);
        end if;
        return jsonb_build_object('ok', false, 'tries_left', 5 - v.failed_attempts, 'reason', 'current_needed');
      end if;
    end if;
    update staff_pins
      set pin_hash = crypt(p_pin, gen_salt('bf', 8)), failed_attempts = 0, last_failed_at = null, updated_at = now()
      where staff_id = auth.uid();
    perform public.audit_screen_lock('pin_changed');
  else
    insert into staff_pins (staff_id, pin_hash, failed_attempts, last_failed_at, updated_at)
    values (auth.uid(), crypt(p_pin, gen_salt('bf', 8)), 0, null, now());
    perform public.audit_screen_lock('pin_set');
  end if;
  return jsonb_build_object('ok', true, 'tries_left', 5, 'reason', null);
end $$;

-- 5. Unlock -----------------------------------------------------------------------------------------------------------
create or replace function public.unlock_with_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v staff_pins%rowtype;
  v_tries int;
begin
  perform public.require_active_staff();
  select * into v from staff_pins where staff_id = auth.uid() for update;
  if not found then
    return jsonb_build_object('ok', false, 'tries_left', 5, 'reason', 'no_pin');
  end if;
  v := public.quick_lock_clear_block(v);

  if public.full_sign_in_due(public.session_signed_in_at(), now()) then
    perform public.audit_screen_lock('unlock_refused_daily');
    return jsonb_build_object('ok', false, 'tries_left', greatest(0, 5 - v.failed_attempts), 'reason', 'sign_in_again');
  end if;
  if v.failed_attempts >= 5 then
    return jsonb_build_object('ok', false, 'tries_left', 0, 'reason', 'too_many');
  end if;

  if p_pin is not null and p_pin ~ '^[0-9]{4,6}$' and v.pin_hash = crypt(p_pin, v.pin_hash) then
    update staff_pins set failed_attempts = 0, last_failed_at = null where staff_id = auth.uid();
    perform public.audit_screen_lock('unlock');
    return jsonb_build_object('ok', true, 'tries_left', 5, 'reason', null);
  end if;

  v_tries := v.failed_attempts + 1;
  update staff_pins set failed_attempts = v_tries, last_failed_at = now() where staff_id = auth.uid();
  perform public.audit_screen_lock(
    case when v_tries >= 5 then 'locked_out' else 'wrong_pin' end,
    jsonb_build_object('attempt', v_tries)
  );
  return jsonb_build_object('ok', false, 'tries_left', greatest(0, 5 - v_tries),
                            'reason', case when v_tries >= 5 then 'too_many' else 'wrong' end);
end $$;

-- 6. Phase 1 functions follow the same rules (nothing in the app calls them any more) ---------------------------------
create or replace function public.verify_my_pin(p_pin text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  return coalesce((public.unlock_with_pin(p_pin) ->> 'ok')::boolean, false);
end $$;

create or replace function public.pin_tries_left() returns int
language plpgsql security definer set search_path = public as $$
begin
  return (public.quick_lock_status() ->> 'tries_left')::int;
end $$;

-- Grants: signed-in staff call these for themselves only; nobody signed out can call anything
do $$
declare f text;
begin
  foreach f in array array[
    'quick_lock_status()', 'set_my_pin(text, text)', 'unlock_with_pin(text)',
    'verify_my_pin(text)', 'pin_tries_left()', 'has_pin()', 'record_screen_lock()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;


-- ═══ TESTS (pretend staff; everything is rolled back) ════════════════════════════════════════════════════════════════

create temp table _r (n serial, name text, pass boolean, detail text);

-- Act as a signed-in person whose session proved who they are at p_signed (epoch seconds); null = no amr at all
create or replace function pg_temp.act_as(p_uid uuid, p_signed timestamptz) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object(
      'sub', p_uid, 'role', 'authenticated', 'aal', 'aal1',
      'amr', case when p_signed is null then '[]'::json
                  else json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from p_signed)::bigint)) end
    )::text, true);
end $$;

create or replace function pg_temp.ok(p_name text, p_pass boolean, p_detail text default null) returns void language sql as $$
  insert into _r (name, pass, detail) values (p_name, coalesce(p_pass, false), p_detail);
$$;

do $$
declare
  v_prop  uuid := (select id from properties order by created_at limit 1);
  v_hk    uuid := gen_random_uuid();
  v_mgr   uuid := gen_random_uuid();
  v_gone  uuid := gen_random_uuid();
  v_now   timestamptz := now();
  v_r     jsonb;
  v_s     jsonb;
  v_err   text;
  v_hash  text;
  v_n     int;
  v_seq   text := '';
begin
  insert into auth.users (id, aud, role, email)
    select x, 'authenticated', 'authenticated', x::text || '@dryrun.invalid' from unnest(array[v_hk, v_mgr, v_gone]) x;
  insert into staff (id, property_id, full_name, roles, active) values
    (v_hk,   v_prop, 'Dry Housekeeper', array['housekeeping']::staff_role[], true),
    (v_mgr,  v_prop, 'Dry Manager',     array['manager']::staff_role[], true),
    (v_gone, v_prop, 'Dry Removed',     array['reception']::staff_role[], false);

  -- 1. The once-a-day rule (pure)
  perform pg_temp.ok('1a signed in 08:00, now 20:00 the same day: no full sign-in needed',
    not full_sign_in_due('2026-11-19 08:00Z', '2026-11-19 20:00Z'));
  perform pg_temp.ok('1b signed in 08:00, now 01:00 next day (17 hours): full sign-in needed',
    full_sign_in_due('2026-11-19 08:00Z', '2026-11-20 01:00Z'));
  perform pg_temp.ok('1c signed in 22:00, now 02:59: still fine',
    not full_sign_in_due('2026-11-19 22:00Z', '2026-11-20 02:59Z'));
  perform pg_temp.ok('1d signed in 22:00, now 03:00 (new business day): full sign-in needed',
    full_sign_in_due('2026-11-19 22:00Z', '2026-11-20 03:00Z'));
  perform pg_temp.ok('1e signed in 03:00, now 03:01: fine',
    not full_sign_in_due('2026-11-20 03:00Z', '2026-11-20 03:01Z'));
  perform pg_temp.ok('1f no sign-in time known: full sign-in needed', full_sign_in_due(null, '2026-11-20 03:01Z'));

  -- 2. A new person has no PIN
  perform pg_temp.act_as(v_hk, v_now - interval '1 second');
  v_s := quick_lock_status();
  perform pg_temp.ok('2 new person: no PIN, 5 tries, no block, no full sign-in due',
    v_s = jsonb_build_object('has_pin', false, 'tries_left', 5, 'blocked', false, 'full_sign_in_due', false), v_s::text);

  -- 3. PIN rules
  v_err := 'none';
  begin perform set_my_pin('12'); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('3a a 2-number PIN is refused (P0001)', v_err = 'P0001', v_err);
  v_err := 'none';
  begin perform set_my_pin('12a4'); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('3b letters are refused (P0001)', v_err = 'P0001', v_err);
  v_err := 'none';
  begin perform set_my_pin('1234'); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('3c 1234 is refused as too easy (P0001)', v_err = 'P0001', v_err);
  v_err := 'none';
  begin perform set_my_pin('0000'); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('3d 0000 is refused as too easy (P0001)', v_err = 'P0001', v_err);
  v_err := 'none';
  begin perform set_my_pin('654321'); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('3e 654321 is refused as too easy (P0001)', v_err = 'P0001', v_err);

  v_r := set_my_pin('258046');
  perform pg_temp.ok('3f a good PIN is saved', (v_r ->> 'ok')::boolean, v_r::text);
  select pin_hash into v_hash from staff_pins where staff_id = v_hk;
  perform pg_temp.ok('3g stored only as a bcrypt hash', v_hash like '$2%' and position('258046' in v_hash) = 0);
  perform pg_temp.ok('3h "PIN chosen" is in the audit log',
    exists (select 1 from audit_log where table_name = 'screen_lock' and actor_id = v_hk and new_data ->> 'event' = 'pin_set'));
  perform pg_temp.ok('3i status now says has a PIN', (quick_lock_status() ->> 'has_pin')::boolean);

  -- 4. Wrong tries count down; the right PIN resets them
  for i in 1..4 loop
    v_r := unlock_with_pin('999999');
    v_seq := v_seq || (v_r ->> 'tries_left') || (v_r ->> 'reason') || ' ';
  end loop;
  perform pg_temp.ok('4a four wrong PINs: 4, 3, 2, 1 tries left', v_seq = '4wrong 3wrong 2wrong 1wrong ', v_seq);
  v_r := unlock_with_pin('258046');
  perform pg_temp.ok('4b the right PIN opens and resets the count',
    v_r = jsonb_build_object('ok', true, 'tries_left', 5, 'reason', null), v_r::text);
  select count(*) into v_n from audit_log where table_name = 'screen_lock' and actor_id = v_hk and new_data ->> 'event' = 'wrong_pin';
  perform pg_temp.ok('4c each wrong PIN is in the audit log (4)', v_n = 4, v_n::text);

  -- 5. Five wrong tries block the PIN
  for i in 1..5 loop v_r := unlock_with_pin('111222'); end loop;
  perform pg_temp.ok('5a the fifth wrong PIN says too many, 0 tries left',
    v_r ->> 'reason' = 'too_many' and (v_r ->> 'tries_left')::int = 0, v_r::text);
  v_r := unlock_with_pin('258046');
  perform pg_temp.ok('5b after that even the right PIN does not open', not (v_r ->> 'ok')::boolean and v_r ->> 'reason' = 'too_many', v_r::text);
  perform pg_temp.ok('5c "locked out" is in the audit log',
    exists (select 1 from audit_log where table_name = 'screen_lock' and actor_id = v_hk and new_data ->> 'event' = 'locked_out'));
  perform pg_temp.ok('5d the old verify_my_pin also refuses (no second way in)', not verify_my_pin('258046'));
  v_err := 'none';
  begin perform set_my_pin('370915'); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('5e cannot choose a new PIN while blocked (P0001)', v_err = 'P0001', v_err);

  -- 6. The block does not wear off with time: only a new full sign-in lifts it
  update staff_pins set last_failed_at = v_now - interval '2 hours' where staff_id = v_hk;
  perform pg_temp.act_as(v_hk, v_now - interval '3 hours');   -- this session signed in BEFORE the wrong tries
  v_s := quick_lock_status();
  perform pg_temp.ok('6a two hours later, same old session: still blocked', (v_s ->> 'blocked')::boolean, v_s::text);
  perform pg_temp.ok('6b pin_tries_left agrees (0)', pin_tries_left() = 0);
  perform pg_temp.act_as(v_hk, v_now - interval '1 second');  -- signed in again with password after the wrong tries
  v_s := quick_lock_status();
  perform pg_temp.ok('6c after a new full sign-in the block is lifted', not (v_s ->> 'blocked')::boolean and (v_s ->> 'tries_left')::int = 5, v_s::text);
  perform pg_temp.ok('6d "block lifted" is in the audit log',
    exists (select 1 from audit_log where table_name = 'screen_lock' and actor_id = v_hk and new_data ->> 'event' = 'pin_block_cleared'));
  perform pg_temp.ok('6e the PIN opens again', (unlock_with_pin('258046') ->> 'ok')::boolean);

  -- 7. Changing my PIN
  perform pg_temp.act_as(v_hk, v_now - interval '30 minutes');  -- not a fresh sign-in
  v_r := set_my_pin('370915');
  perform pg_temp.ok('7a change without the current PIN (not freshly signed in): asks for it',
    v_r ->> 'reason' = 'current_needed' and not (v_r ->> 'ok')::boolean, v_r::text);
  v_r := set_my_pin('370915', '000111');
  perform pg_temp.ok('7b a wrong current PIN counts as a wrong try (4 left)',
    v_r ->> 'reason' = 'wrong' and (v_r ->> 'tries_left')::int = 4, v_r::text);
  v_r := set_my_pin('370915', '258046');
  perform pg_temp.ok('7c with the right current PIN the PIN changes', (v_r ->> 'ok')::boolean, v_r::text);
  perform pg_temp.ok('7d the new PIN opens, the old one does not',
    (unlock_with_pin('370915') ->> 'ok')::boolean and not (unlock_with_pin('258046') ->> 'ok')::boolean);
  perform pg_temp.ok('7e "PIN changed" is in the audit log',
    exists (select 1 from audit_log where table_name = 'screen_lock' and actor_id = v_hk and new_data ->> 'event' = 'pin_changed'));
  perform pg_temp.act_as(v_hk, v_now - interval '2 minutes');   -- forgot the PIN: signed in again just now
  v_r := set_my_pin('480726');
  perform pg_temp.ok('7f just signed in fully: a new PIN without the old one', (v_r ->> 'ok')::boolean, v_r::text);
  perform pg_temp.ok('7g the newest PIN opens', (unlock_with_pin('480726') ->> 'ok')::boolean);

  -- 8. Once a day: a session from yesterday cannot be opened with the PIN
  perform pg_temp.act_as(v_hk, v_now - interval '17 hours');
  v_r := unlock_with_pin('480726');
  perform pg_temp.ok('8a 17-hour-old sign-in: the right PIN says sign in again',
    not (v_r ->> 'ok')::boolean and v_r ->> 'reason' = 'sign_in_again', v_r::text);
  perform pg_temp.ok('8b status says a full sign-in is due', (quick_lock_status() ->> 'full_sign_in_due')::boolean);
  select failed_attempts into v_n from staff_pins where staff_id = v_hk;
  perform pg_temp.ok('8c that is not counted as a wrong try', v_n = 0, v_n::text);
  perform pg_temp.ok('8d "refused, sign in again" is in the audit log',
    exists (select 1 from audit_log where table_name = 'screen_lock' and actor_id = v_hk and new_data ->> 'event' = 'unlock_refused_daily'));
  perform pg_temp.act_as(v_hk, null);
  perform pg_temp.ok('8e a token with no sign-in record: sign in again', unlock_with_pin('480726') ->> 'reason' = 'sign_in_again');

  -- 9. One person cannot touch another's PIN
  perform pg_temp.act_as(v_mgr, v_now - interval '1 second');
  v_r := unlock_with_pin('480726');
  perform pg_temp.ok('9a the manager typing the housekeeper''s PIN: no PIN of their own', v_r ->> 'reason' = 'no_pin', v_r::text);
  perform pg_temp.ok('9b the manager has no PIN yet', not (quick_lock_status() ->> 'has_pin')::boolean);
  select failed_attempts into v_n from staff_pins where staff_id = v_hk;
  perform pg_temp.ok('9c the housekeeper''s count is untouched', v_n = 0, v_n::text);

  -- 10. Signed out or removed staff get nothing
  perform pg_temp.act_as(v_gone, v_now - interval '1 second');
  v_err := 'none';
  begin perform quick_lock_status(); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('10a a removed person is refused (42501)', v_err = '42501', v_err);
  perform set_config('request.jwt.claims', '', true);
  v_err := 'none';
  begin perform unlock_with_pin('480726'); exception when others then v_err := sqlstate; end;
  perform pg_temp.ok('10b nobody signed in is refused (42501)', v_err = '42501', v_err);

  -- 11. The browser cannot read PINs
  perform pg_temp.act_as(v_hk, v_now - interval '1 second');
  execute 'set local role authenticated';
  v_err := 'read';
  begin perform count(*) from staff_pins; exception when others then v_err := sqlstate; end;
  execute 'reset role';
  perform pg_temp.ok('11 signed-in staff cannot read the PIN table (42501)', v_err = '42501', v_err);
end $$;

-- 12. Who may call what
select pg_temp.ok('12a signed-in staff may call quick_lock_status, set_my_pin, unlock_with_pin',
  has_function_privilege('authenticated', 'public.quick_lock_status()', 'execute')
  and has_function_privilege('authenticated', 'public.set_my_pin(text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.unlock_with_pin(text)', 'execute'));
select pg_temp.ok('12b signed-out visitors may call none of them',
  not has_function_privilege('anon', 'public.quick_lock_status()', 'execute')
  and not has_function_privilege('anon', 'public.set_my_pin(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.unlock_with_pin(text)', 'execute'));
select pg_temp.ok('12c the inside helpers cannot be called from the browser',
  not has_function_privilege('authenticated', 'public.session_signed_in_at()', 'execute')
  and not has_function_privilege('authenticated', 'public.quick_lock_clear_block(public.staff_pins)', 'execute')
  and not has_function_privilege('authenticated', 'public.audit_screen_lock(text, jsonb)', 'execute'));
select pg_temp.ok('12d the old one-argument set_my_pin is gone',
  to_regprocedure('public.set_my_pin(text)') is null);

select n, name, case when pass then 'PASS' else 'FAIL' end as result, detail from _r
union all
select 9999, 'SUMMARY', case when bool_and(pass) then 'PASS' else 'FAIL' end, count(*) filter (where pass) || ' of ' || count(*) || ' checks passed' from _r
order by 1;

rollback;
