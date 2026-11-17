-- Phase 3: lock down direct database writes.  NOT YET APPLIED (dry-run only).
-- Requires security_hardening.sql, phase1_roles_and_audit.sql, phase2_bookings.sql,
-- phase2_housekeeping.sql, maintenance_issues.sql. One transaction. Safe to re-run.
--
-- THE RULE (PRODUCT.md): money changes only through server functions; nothing is deleted;
-- nobody approves their own work; everything is audited.
--
-- WHAT WAS WRONG (confirmed against the live database):
--   * Reception could INSERT charges, folios and reservations straight from the browser,
--     bypassing create_reservation / run_night_audit and every check inside them.
--   * Any staff member could UPDATE any maintenance issue, including its activity history,
--     resolution and the "blocks sale" flag. Any housekeeper could UPDATE any cleaning task.
--   * Managers could UPDATE any unit column, including the nightly rate and status.
--   * The "authenticated" role held DELETE and TRUNCATE on every table (row-level security was the
--     only thing stopping it) and "anon" held full privileges everywhere.
--
-- !!! ORDER OF ROLL-OUT (read this) !!!
--   STEP 1  Apply PART A only (new functions and columns; purely additive, nothing existing breaks).
--   STEP 2  Ship the new app build. It calls the mi_* functions and set_unit_details, and no
--           longer writes those tables directly.
--   STEP 3  Apply PART B (drops the write policies and revokes the grants). Applying PART B while
--           an OLD app build is still open in someone's browser makes that build's saves fail
--           with "permission denied" until they refresh.
--   To split the file: PART A is everything between "PART A" and "PART B - SPLIT POINT". For a
--   split run, wrap each half in its own transaction (begin ... commit). The file as written does both in ONE
--   transaction, which is only right when the new app is already live.
--
-- NOT TOUCHED ON PURPOSE: night_audits policies ("Managers create audits", "Managers update
-- audits") and its INSERT/UPDATE grants. Night audit is being rebuilt separately.
--
-- ERRORS: messages meant for people use SQLSTATE P0001 (the app shows the text as written);
-- 42501 = not allowed.

begin;

-- ====================================================================================================
-- PART A - additive: columns and functions
-- ====================================================================================================

-- 1. Who is assigned / who resolved, by id (names alone cannot enforce "assigned to you" or
--    "you cannot approve your own work").
alter table public.maintenance_issues
  add column if not exists assignee_id uuid references public.staff (id) on delete set null,
  add column if not exists resolved_by uuid references public.staff (id) on delete set null;

-- Backfill assignee_id where the stored name matches exactly one staff member.
update public.maintenance_issues mi
   set assignee_id = s.id
  from public.staff s
 where mi.assignee_id is null
   and mi.assignee_name is not null
   and lower(s.full_name) = lower(mi.assignee_name)
   and (select count(*) from public.staff x where lower(x.full_name) = lower(mi.assignee_name)) = 1;

-- 2. Internal helpers (not callable by app users) -------------------------------------------------------
create or replace function public.mi_actor() returns public.staff
language plpgsql stable security definer set search_path = public as $$
declare s public.staff;
begin
  select * into s from public.staff where id = auth.uid() and active;
  if s.id is null then
    raise exception 'Only active staff can change maintenance issues' using errcode = '42501';
  end if;
  return s;
end $$;

create or replace function public.mi_lock(p_id text) returns public.maintenance_issues
language plpgsql security definer set search_path = public as $$
declare i public.maintenance_issues;
begin
  select * into i from public.maintenance_issues where id = p_id for update;
  if i.id is null then raise exception 'Issue not found' using errcode = 'P0001'; end if;
  return i;
end $$;

-- One activity line, stamped with the real time. History is only ever appended by the server.
create or replace function public.mi_ev(p_text text, p_by text) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_array(jsonb_build_object('text', p_text || ' · ' || coalesce(p_by, 'unknown'), 'at', now()));
$$;

revoke execute on function public.mi_actor() from public, anon, authenticated;
revoke execute on function public.mi_lock(text) from public, anon, authenticated;
revoke execute on function public.mi_ev(text, text) from public, anon, authenticated;

-- 3. Assign ------------------------------------------------------------------------------------------------
-- Managers assign anyone (or clear the assignee with null). Maintenance staff may only take an
-- unassigned issue for themselves.
create or replace function public.mi_assign(p_id text, p_assignee_name text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s    public.staff := public.mi_actor();
  v_mgr  boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_mnt  boolean := public.has_staff_role(array['maintenance']::public.staff_role[]);
  i      public.maintenance_issues;
  v_to   uuid;
  v_name text;
begin
  if not (v_mgr or v_mnt) then
    raise exception 'Only maintenance staff and managers can assign issues' using errcode = '42501';
  end if;
  i := public.mi_lock(p_id);
  if i.status in ('resolved', 'cancelled') then
    raise exception 'This issue is already % and cannot be reassigned', i.status using errcode = 'P0001';
  end if;

  if nullif(trim(coalesce(p_assignee_name, '')), '') is not null then
    v_to := public.hk_staff_id_by_name(p_assignee_name);
    select full_name into v_name from public.staff where id = v_to;
  end if;
  if not v_mgr then
    if v_to is distinct from v_s.id then
      raise exception 'You can only assign an issue to yourself' using errcode = '42501';
    end if;
    if i.assignee_id is not null and i.assignee_id <> v_s.id then
      raise exception 'This issue is already assigned to someone else' using errcode = '42501';
    end if;
  end if;
  if v_to is not distinct from i.assignee_id then
    return json_build_object('issue_id', i.id, 'status', i.status, 'changed', false);
  end if;

  update public.maintenance_issues
     set assignee_id   = v_to,
         assignee_name = v_name,
         status        = case when v_to is null then 'new'
                              when status = 'new' then 'assigned'
                              else status end,
         activity      = activity || public.mi_ev(case when v_to is null then 'Unassigned'
                                                       else 'Assigned to ' || v_name end, v_s.full_name)
   where id = i.id returning * into i;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true);
end $$;

-- 4. Start work -----------------------------------------------------------------------------------------------
create or replace function public.mi_start(p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s   public.staff := public.mi_actor();
  v_mgr boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_mnt boolean := public.has_staff_role(array['maintenance']::public.staff_role[]);
  i     public.maintenance_issues;
begin
  if not (v_mgr or v_mnt) then
    raise exception 'Only maintenance staff and managers can start work on an issue' using errcode = '42501';
  end if;
  i := public.mi_lock(p_id);
  if i.status = 'in_progress' then
    return json_build_object('issue_id', i.id, 'status', i.status, 'changed', false);
  end if;
  if i.status not in ('assigned', 'blocked') then
    raise exception 'Only an assigned issue can be started (this one is %)', i.status using errcode = 'P0001';
  end if;
  if i.assignee_id is null then
    raise exception 'Assign the issue to someone before starting it' using errcode = 'P0001';
  end if;
  if not v_mgr and i.assignee_id <> v_s.id then
    raise exception 'This issue is assigned to someone else' using errcode = '42501';
  end if;

  update public.maintenance_issues
     set status = 'in_progress', activity = activity || public.mi_ev('Work started', v_s.full_name)
   where id = i.id returning * into i;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true);
end $$;

-- 5. Resolve -------------------------------------------------------------------------------------------------
-- A note of at least 10 characters is REQUIRED. An "after" photo is OPTIONAL for now: the project
-- has no storage bucket yet, so photos cannot be captured reliably. RECOMMENDATION: once photo
-- storage exists, require p_photo when the issue is blocking (proof the repair was done before the
-- unit is returned to sale). To switch that on, uncomment the marked check below.
-- The unit stays blocked after resolving; a manager returns it to sale with mi_unblock_unit.
create or replace function public.mi_resolve(p_id text, p_note text, p_photo jsonb default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s    public.staff := public.mi_actor();
  v_mgr  boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_mnt  boolean := public.has_staff_role(array['maintenance']::public.staff_role[]);
  v_note text := trim(coalesce(p_note, ''));
  i      public.maintenance_issues;
  v_ph   jsonb;
begin
  if not (v_mgr or v_mnt) then
    raise exception 'Only maintenance staff and managers can resolve issues' using errcode = '42501';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Describe what was done (at least 10 characters) before resolving' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'The resolution note is too long (1000 characters at most)' using errcode = 'P0001';
  end if;
  i := public.mi_lock(p_id);
  if i.status = 'resolved' then
    return json_build_object('issue_id', i.id, 'status', i.status, 'changed', false);
  end if;
  if i.status = 'cancelled' then
    raise exception 'This issue was cancelled' using errcode = 'P0001';
  end if;
  if not v_mgr then
    if i.assignee_id is distinct from v_s.id then
      raise exception 'This issue is not assigned to you' using errcode = '42501';
    end if;
    if i.status <> 'in_progress' then
      raise exception 'Start work on the issue before resolving it' using errcode = 'P0001';
    end if;
  end if;

  if p_photo is not null then
    if jsonb_typeof(p_photo) <> 'object' or nullif(p_photo ->> 'url', '') is null
       or octet_length(p_photo::text) > 1500000 then
      raise exception 'The photo could not be attached' using errcode = 'P0001';
    end if;
    v_ph := jsonb_build_object('id', coalesce(p_photo ->> 'id', gen_random_uuid()::text),
                               'url', p_photo ->> 'url',
                               'caption', left(coalesce(p_photo ->> 'caption', 'After repair'), 200),
                               'phase', 'after', 'at', now());
  -- elsif i.blocking then
  --   raise exception 'Add an "after" photo before resolving a blocking issue' using errcode = 'P0001';
  end if;

  update public.maintenance_issues
     set status      = 'resolved',
         resolution  = v_note,
         resolved_at = now(),
         resolved_by = v_s.id,
         photos      = case when v_ph is null then photos else photos || jsonb_build_array(v_ph) end,
         activity    = activity || public.mi_ev('Issue resolved', v_s.full_name)
   where id = i.id returning * into i;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true, 'unit_still_blocked', i.blocking);
end $$;

-- 6. Reopen ---------------------------------------------------------------------------------------------------
create or replace function public.mi_reopen(p_id text, p_reason text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s   public.staff := public.mi_actor();
  v_why text := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Reopened');
  i     public.maintenance_issues;
begin
  if not public.has_staff_role(array['owner','manager','maintenance']::public.staff_role[]) then
    raise exception 'Only maintenance staff and managers can reopen issues' using errcode = '42501';
  end if;
  i := public.mi_lock(p_id);
  if i.status <> 'resolved' then
    raise exception 'Only a resolved issue can be reopened (this one is %)', i.status using errcode = 'P0001';
  end if;
  update public.maintenance_issues
     set status      = case when assignee_id is null then 'new' else 'assigned' end,
         resolved_at = null,
         resolved_by = null,
         resolution  = null,
         -- the old resolution text is kept in the history, never lost
         activity    = activity || public.mi_ev('Reopened: ' || left(v_why, 200)
                         || ' (previous resolution: ' || left(coalesce(i.resolution, '-'), 300) || ')', v_s.full_name)
   where id = i.id returning * into i;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true);
end $$;

-- 7. Progress note ----------------------------------------------------------------------------------------------
-- Any active staff member may add a note. Author and time come from the server.
create or replace function public.mi_add_note(p_id text, p_text text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s    public.staff := public.mi_actor();
  v_text text := trim(coalesce(p_text, ''));
  i      public.maintenance_issues;
begin
  if char_length(v_text) < 1 or char_length(v_text) > 1000 then
    raise exception 'A note must be between 1 and 1000 characters' using errcode = 'P0001';
  end if;
  i := public.mi_lock(p_id);
  if i.status = 'cancelled' then
    raise exception 'This issue was cancelled' using errcode = 'P0001';
  end if;
  if jsonb_array_length(i.notes) >= 200 then
    raise exception 'This issue has too many notes' using errcode = 'P0001';
  end if;
  update public.maintenance_issues
     set notes    = notes || jsonb_build_array(jsonb_build_object('text', v_text, 'author', v_s.full_name, 'at', now())),
         activity = activity || public.mi_ev('Note posted', v_s.full_name)
   where id = i.id returning * into i;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true);
end $$;

-- 8. Edit severity / category / description ----------------------------------------------------------------------
-- Owner, manager, maintenance: any of the three. The reporter: description only, while the issue is
-- still new. Only a manager may lower a critical issue. Null leaves a field as it is.
create or replace function public.mi_update(
  p_id          text,
  p_priority    text default null,
  p_category    text default null,
  p_description text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s    public.staff := public.mi_actor();
  v_mgr  boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_work boolean := public.has_staff_role(array['owner','manager','maintenance']::public.staff_role[]);
  v_pri  text := nullif(lower(trim(coalesce(p_priority, ''))), '');
  v_cat  text := nullif(trim(coalesce(p_category, '')), '');
  v_desc text := nullif(trim(coalesce(p_description, '')), '');
  v_log  text[] := '{}';
  i      public.maintenance_issues;
begin
  i := public.mi_lock(p_id);
  if i.status in ('resolved', 'cancelled') then
    raise exception 'This issue is % and can no longer be edited (reopen it first)', i.status using errcode = 'P0001';
  end if;
  if not v_work then
    if not (i.reporter_id = v_s.id and i.status = 'new' and v_pri is null and v_cat is null) then
      raise exception 'You cannot edit this issue' using errcode = '42501';
    end if;
  end if;
  if v_pri is not null and v_pri not in ('low', 'normal', 'high', 'critical') then
    raise exception 'Unknown severity: %', p_priority using errcode = 'P0001';
  end if;
  if v_cat is not null and v_cat not in
     ('Air conditioning', 'Plumbing', 'Electrical', 'Furniture', 'Cleanliness', 'Other') then
    raise exception 'Unknown category: %', p_category using errcode = 'P0001';
  end if;
  if v_desc is not null and char_length(v_desc) not between 10 and 500 then
    raise exception 'The description must be between 10 and 500 characters' using errcode = 'P0001';
  end if;
  if v_pri is not null and v_pri <> i.priority then
    if i.priority = 'critical' and not v_mgr then
      raise exception 'Only a manager can lower a critical issue' using errcode = '42501';
    end if;
    v_log := v_log || ('Severity set to ' || v_pri);
  else v_pri := null; end if;
  if v_cat is not null and v_cat <> i.category then v_log := v_log || ('Category set to ' || v_cat);
  else v_cat := null; end if;
  if v_desc is not null and v_desc <> i.description then v_log := v_log || 'Description edited';
  else v_desc := null; end if;
  if cardinality(v_log) = 0 then
    return json_build_object('issue_id', i.id, 'status', i.status, 'changed', false);
  end if;

  update public.maintenance_issues
     set priority    = coalesce(v_pri, priority),
         category    = coalesce(v_cat, category),
         description = coalesce(v_desc, description),
         activity    = activity || public.mi_ev(array_to_string(v_log, '; '), v_s.full_name)
   where id = i.id returning * into i;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true);
end $$;

-- 9. Cancel (never delete) -----------------------------------------------------------------------------------------
-- Owner/manager, or the reporter while the issue is still new. A blocking issue must have its unit
-- returned to sale first, so cancelling can never strand a blocked unit.
create or replace function public.mi_cancel(p_id text, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s   public.staff := public.mi_actor();
  v_mgr boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_why text := trim(coalesce(p_reason, ''));
  i     public.maintenance_issues;
begin
  if char_length(v_why) < 5 then
    raise exception 'Give a reason for cancelling (at least 5 characters)' using errcode = 'P0001';
  end if;
  i := public.mi_lock(p_id);
  if i.status = 'cancelled' then
    return json_build_object('issue_id', i.id, 'status', i.status, 'changed', false);
  end if;
  if not v_mgr and not (i.reporter_id = v_s.id and i.status = 'new') then
    raise exception 'Only a manager can cancel this issue' using errcode = '42501';
  end if;
  if i.blocking then
    raise exception 'This issue is blocking its unit. Return the unit to sale first, then cancel.' using errcode = 'P0001';
  end if;
  update public.maintenance_issues
     set status = 'cancelled', activity = activity || public.mi_ev('Cancelled: ' || left(v_why, 300), v_s.full_name)
   where id = i.id returning * into i;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true);
end $$;

-- 10. Block the unit for an open issue ---------------------------------------------------------------------------------
create or replace function public.mi_block_unit(p_id text, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s   public.staff := public.mi_actor();
  v_why text := trim(coalesce(p_reason, ''));
  i     public.maintenance_issues;
  u     public.units;
begin
  if not public.has_staff_role(array['owner','manager','maintenance']::public.staff_role[]) then
    raise exception 'Only maintenance staff and managers can take a unit out of sale' using errcode = '42501';
  end if;
  if char_length(v_why) < 3 then
    raise exception 'Give a reason for taking the unit out of sale (at least 3 characters)' using errcode = 'P0001';
  end if;
  i := public.mi_lock(p_id);
  if i.status in ('resolved', 'cancelled') then
    raise exception 'This issue is % - open a new issue to block the unit', i.status using errcode = 'P0001';
  end if;
  if i.blocking then
    return json_build_object('issue_id', i.id, 'status', i.status, 'changed', false);
  end if;
  select * into u from public.units where id = i.unit_id for update;
  update public.maintenance_issues
     set blocking = true,
         previous_unit_status = case when coalesce(u.status, '') in ('out_of_service', 'maintenance', 'house_use')
                                     then previous_unit_status else u.status end,
         activity = activity || public.mi_ev('Unit blocked: ' || left(v_why, 300), v_s.full_name)
   where id = i.id returning * into i;
  update public.units
     set status = 'out_of_service', block_reason = left(v_why, 300),
         blocked_at = coalesce(case when status = 'out_of_service' then blocked_at end, now())
   where id = u.id;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true);
end $$;

-- 11. Return the unit to sale ---------------------------------------------------------------------------------------------
-- DECISION (flagged for the owner): owner/manager only, and NO SELF-APPROVAL: the person who
-- resolved the issue, or who is assigned to it, cannot also return the unit to sale. The reporter
-- is NOT barred (reporters are usually housekeepers who lack the role anyway; a manager who spotted
-- a fault is allowed to approve the fix someone else did). A one-person hotel therefore needs a
-- second manager/owner for repairs the first one did themselves - that is the point of the rule.
-- Unblocking an issue that was not resolved needs a real reason (10+ characters, "false alarm...").
-- The unit goes back to 'ready' (as the screen has always done) unless another open blocking issue
-- still holds it; an occupied or otherwise-moved unit is left alone.
create or replace function public.mi_unblock_unit(p_id text, p_reason text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_s   public.staff := public.mi_actor();
  v_why text := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Repair checked');
  i     public.maintenance_issues;
  u     public.units;
  v_other boolean;
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only a manager can return a unit to sale' using errcode = '42501';
  end if;
  i := public.mi_lock(p_id);
  if not i.blocking then
    return json_build_object('issue_id', i.id, 'status', i.status, 'changed', false);
  end if;
  if i.resolved_by = v_s.id or i.assignee_id = v_s.id then
    raise exception 'You worked on this repair, so someone else must approve returning the unit to sale' using errcode = 'P0001';
  end if;
  if i.status not in ('resolved', 'cancelled') and char_length(v_why) < 10 then
    raise exception 'This issue is not resolved. Explain why the unit can be sold (at least 10 characters).' using errcode = 'P0001';
  end if;

  update public.maintenance_issues
     set blocking = false, activity = activity || public.mi_ev('Returned to sale: ' || left(v_why, 300), v_s.full_name)
   where id = i.id returning * into i;

  select * into u from public.units where id = i.unit_id for update;
  select exists (select 1 from public.maintenance_issues o
                  where o.unit_id = i.unit_id and o.id <> i.id and o.blocking
                    and o.status not in ('resolved', 'cancelled')) into v_other;
  if not v_other and coalesce(u.status, '') in ('out_of_service', 'maintenance') then
    update public.units set status = 'ready', block_reason = null, blocked_at = null where id = u.id;
  end if;
  return json_build_object('issue_id', i.id, 'status', i.status, 'changed', true,
                           'unit_status', (select status from public.units where id = i.unit_id));
end $$;

-- 12. Unit floor / capacity (managers) ------------------------------------------------------------------------------------
-- Replaces direct UPDATE on units. Status, keys and blocks already have functions; the nightly
-- rate is deliberately NOT editable from the browser (it feeds the night audit).
create or replace function public.set_unit_details(p_unit_id uuid, p_floor integer, p_capacity integer)
returns json
language plpgsql security definer set search_path = public as $$
declare u public.units;
begin
  if not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only a manager can change unit details' using errcode = '42501';
  end if;
  if p_floor is null or p_floor < -5 or p_floor > 100 then
    raise exception 'Floor must be between -5 and 100' using errcode = 'P0001';
  end if;
  if p_capacity is null or p_capacity < 1 or p_capacity > 20 then
    raise exception 'Capacity must be between 1 and 20' using errcode = 'P0001';
  end if;
  select * into u from public.units where id = p_unit_id for update;
  if u.id is null then raise exception 'Unit not found' using errcode = 'P0001'; end if;
  if u.floor = p_floor and u.capacity = p_capacity then
    return json_build_object('unit_id', u.id, 'changed', false);
  end if;
  update public.units set floor = p_floor, capacity = p_capacity where id = u.id;
  return json_build_object('unit_id', u.id, 'changed', true);
end $$;

-- 13. Grants for the new functions -------------------------------------------------------------------------------------------------
revoke execute on function public.mi_assign(text, text) from public, anon;
revoke execute on function public.mi_start(text) from public, anon;
revoke execute on function public.mi_resolve(text, text, jsonb) from public, anon;
revoke execute on function public.mi_reopen(text, text) from public, anon;
revoke execute on function public.mi_add_note(text, text) from public, anon;
revoke execute on function public.mi_update(text, text, text, text) from public, anon;
revoke execute on function public.mi_cancel(text, text) from public, anon;
revoke execute on function public.mi_block_unit(text, text) from public, anon;
revoke execute on function public.mi_unblock_unit(text, text) from public, anon;
revoke execute on function public.set_unit_details(uuid, integer, integer) from public, anon;
grant execute on function public.mi_assign(text, text) to authenticated;
grant execute on function public.mi_start(text) to authenticated;
grant execute on function public.mi_resolve(text, text, jsonb) to authenticated;
grant execute on function public.mi_reopen(text, text) to authenticated;
grant execute on function public.mi_add_note(text, text) to authenticated;
grant execute on function public.mi_update(text, text, text, text) to authenticated;
grant execute on function public.mi_cancel(text, text) to authenticated;
grant execute on function public.mi_block_unit(text, text) to authenticated;
grant execute on function public.mi_unblock_unit(text, text) to authenticated;
grant execute on function public.set_unit_details(uuid, integer, integer) to authenticated;

-- ====================================================================================================
-- PART B - SPLIT POINT. Everything below breaks OLD app builds. Apply only after the new build is live.
-- ====================================================================================================

-- 14. Drop the write policies that let the browser change money, bookings, issues and tasks ----------------
-- (create_reservation already creates the guest, the booking and its folio; run_night_audit posts
--  charges; hk_* and mi_* own tasks and issues; set_unit_block / record_unit_keys /
--  set_unit_details own units.)
drop policy if exists "Front office adds charges"                   on public.charges;
drop policy if exists "Front office opens folios"                   on public.folios;
drop policy if exists "Front office creates bookings"              on public.reservations;
drop policy if exists "Staff can insert guests"                    on public.guests;
drop policy if exists "Managers create tasks"                      on public.housekeeping_tasks;
drop policy if exists "Housekeeping and managers update tasks"     on public.housekeeping_tasks;
drop policy if exists "staff report issues"                        on public.maintenance_issues;
drop policy if exists "staff update issues"                        on public.maintenance_issues;
drop policy if exists "Managers update units"                      on public.units;
-- KEPT on purpose: "Front office updates guests" (contact details; no money; audited by trigger),
-- "Managers add units" (new rooms; audited), "Owner updates property" (owner settings; audited),
-- and both night_audits policies (night audit is being rebuilt elsewhere).

-- 15. Table privileges: defence in depth behind row-level security -----------------------------------------------
-- Nobody signed out ("anon") needs any table. Signed-in staff keep SELECT everywhere, plus only the
-- few writes that still have a policy. DELETE and TRUNCATE go everywhere: nothing is ever deleted.
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p') loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke delete, truncate, references, trigger on public.%I from authenticated', t);
    begin
      execute format('revoke maintain on public.%I from authenticated', t);
    exception when others then null;   -- MAINTAIN exists only on PostgreSQL 17+
    end;
  end loop;
end $$;

-- Writes with no remaining policy: remove the privilege too.
revoke insert, update on public.charges             from authenticated;
revoke insert, update on public.folios              from authenticated;
revoke insert, update on public.payments            from authenticated;
revoke insert, update on public.reservations        from authenticated;
revoke insert, update on public.housekeeping_tasks  from authenticated;
revoke insert, update on public.maintenance_issues  from authenticated;
revoke insert, update on public.staff               from authenticated;
revoke insert, update on public.audit_log           from authenticated;
revoke insert, update on public.reservation_events  from authenticated;
revoke insert         on public.guests              from authenticated;
revoke        update  on public.units               from authenticated;
-- cash_shifts (phase3_cash_shifts.sql) is a separate script; if it is applied, lock it the same way.
do $$
begin
  if to_regclass('public.cash_shifts') is not null then
    execute 'revoke all on public.cash_shifts from anon';
    execute 'revoke insert, update, delete, truncate, references, trigger on public.cash_shifts from authenticated';
  end if;
end $$;

commit;
