-- APPLIED to production 2026-11-17 (owner approved; dry run with rollback passed first).
-- Phase 2: housekeeping and unit edits that actually persist.
-- Requires security_hardening.sql and phase1_roles_and_audit.sql. One transaction. Safe to re-run.
-- Safe to apply before the new client ships: only adds columns (with defaults) and functions;
-- nothing existing is replaced.
--
-- Why: the app only saved task status and unit status. Assignee, checklist ticks, notes, new tasks,
-- keys and block reasons looked saved but vanished on the next refresh, and housekeepers could not
-- update `units` (row-level security), so finishing a clean never made the room ready.
-- Every function below is SECURITY DEFINER, checks the caller's role itself, locks the row it
-- changes, and is safe to repeat. Activity lines are appended on the server (with the real time),
-- not accepted as a whole array from the browser.
--
-- Photos: NO storage bucket exists in this project (storage.buckets is empty), so task photos are
-- not persisted. The app shows the photo control as "coming soon" on cleaning tasks.

-- Errors meant for people use SQLSTATE P0001 so the app shows their text (see src/lib/errors.ts).

begin;

-- 1. Columns -----------------------------------------------------------------------------------
alter table public.housekeeping_tasks
  add column if not exists item_notes  jsonb not null default '[]'::jsonb,
  add column if not exists notes       jsonb not null default '[]'::jsonb,
  add column if not exists activity    jsonb not null default '[]'::jsonb,
  add column if not exists assigned_at timestamptz,
  add column if not exists started_at  timestamptz;

alter table public.units
  add column if not exists floor        integer not null default 1,
  add column if not exists capacity     integer not null default 2,
  add column if not exists keys         integer not null default 0,
  add column if not exists key_guest    text,
  add column if not exists lost_key     text,
  add column if not exists blocked_at   timestamptz,
  add column if not exists block_reason text;

-- 2. Internal helpers (not callable by app users) --------------------------------------------------
-- Task status -> unit status, same rule as the screen (applyTask): never touch a unit that is
-- occupied, in maintenance or out of service.
create or replace function public.hk_sync_unit(p_unit_id uuid, p_task_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_target text := case p_task_status
    when 'in_progress' then 'cleaning'
    when 'cleaned'     then 'cleaned'
    when 'ready'       then 'ready'
    else null end;
begin
  if v_target is null then return; end if;
  update units set status = v_target
   where id = p_unit_id and coalesce(status, '') not in ('out_of_service', 'maintenance', 'occupied');
end $$;

create or replace function public.hk_append_events(p_events text[])
returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('text', e, 'at', now())), '[]'::jsonb)
  from unnest(coalesce(p_events, '{}'::text[])) as e
  where nullif(trim(e), '') is not null;
$$;

revoke execute on function public.hk_sync_unit(uuid, text) from public, anon, authenticated;
revoke execute on function public.hk_append_events(text[]) from public, anon, authenticated;

-- Resolve a staff display name to an id. Errors if missing or ambiguous.
create or replace function public.hk_staff_id_by_name(p_name text)
returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_ids uuid[];
begin
  select array_agg(id) into v_ids from staff
   where lower(full_name) = lower(trim(p_name)) and coalesce(active, true);
  if v_ids is null then
    raise exception 'No active staff member called %', p_name using errcode = 'P0001';
  end if;
  if cardinality(v_ids) > 1 then
    raise exception 'More than one staff member is called %. Ask the owner to rename one.', p_name using errcode = 'P0001';
  end if;
  return v_ids[1];
end $$;
revoke execute on function public.hk_staff_id_by_name(text) from public, anon, authenticated;

-- 3. create task ----------------------------------------------------------------------------------
-- Managers create any task. A housekeeper may only create a task assigned to themselves
-- (the "start cleaning" button on a unit). p_id is a client-generated uuid: repeating the call
-- with the same id returns the existing task instead of creating a second one.
create or replace function public.hk_create_task(
  p_id            uuid,
  p_unit_id       uuid,
  p_type          text,
  p_priority      boolean default false,
  p_assignee_name text default null,
  p_status        text default null,
  p_events        text[] default '{}'
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_is_mgr boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_unit   public.units;
  v_assignee uuid;
  v_status text;
  v_type   text := lower(coalesce(p_type, ''));
  t public.housekeeping_tasks;
begin
  if not public.has_staff_role(array['owner','manager','housekeeping']::public.staff_role[]) then
    raise exception 'Only housekeeping and managers can create cleaning tasks' using errcode = '42501';
  end if;
  if p_id is null then raise exception 'A task id is required' using errcode = 'P0001'; end if;

  select * into t from housekeeping_tasks where id = p_id;
  if t.id is not null then
    return json_build_object('task_id', t.id, 'status', t.status, 'changed', false);
  end if;

  if v_type not in ('checkout', 'stayover', 'deep') then
    raise exception 'Unknown task type: %', p_type using errcode = 'P0001';
  end if;
  select * into v_unit from units where id = p_unit_id for update;
  if v_unit.id is null then raise exception 'Unit not found' using errcode = 'P0001'; end if;

  if nullif(trim(coalesce(p_assignee_name, '')), '') is not null then
    v_assignee := public.hk_staff_id_by_name(p_assignee_name);
  end if;
  if not v_is_mgr and v_assignee is distinct from auth.uid() then
    raise exception 'Housekeepers can only create tasks for themselves' using errcode = '42501';
  end if;

  v_status := lower(coalesce(p_status, case when v_assignee is null then 'unassigned' else 'assigned' end));
  if v_status not in ('unassigned', 'assigned', 'in_progress') then
    raise exception 'A new task cannot start as %', p_status using errcode = 'P0001';
  end if;
  if v_assignee is null and v_status <> 'unassigned' then v_status := 'unassigned'; end if;
  if v_assignee is not null and v_status = 'unassigned' then v_status := 'assigned'; end if;

  insert into housekeeping_tasks (id, property_id, unit_id, type, status, assignee_id, priority,
                                  checklist, item_notes, notes, activity, assigned_at, started_at)
  values (p_id, v_unit.property_id, v_unit.id, v_type, v_status, v_assignee, coalesce(p_priority, false),
          '[false,false,false,false,false,false]'::jsonb, '["","","","","",""]'::jsonb, '[]'::jsonb,
          jsonb_build_array(jsonb_build_object('text', 'Task created', 'at', now())) || public.hk_append_events(p_events),
          case when v_assignee is not null then now() end,
          case when v_status = 'in_progress' then now() end)
  returning * into t;

  perform public.hk_sync_unit(t.unit_id, t.status);
  return json_build_object('task_id', t.id, 'status', t.status, 'changed', true);
end $$;

-- 4. assign task -------------------------------------------------------------------------------------
-- Managers assign anyone; a housekeeper may only take an open task for themselves.
-- p_assignee_name null = unassign (managers only).
create or replace function public.hk_assign_task(
  p_task_id       uuid,
  p_assignee_name text,
  p_events        text[] default '{}'
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_is_mgr boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_assignee uuid;
  t public.housekeeping_tasks;
begin
  if not public.has_staff_role(array['owner','manager','housekeeping']::public.staff_role[]) then
    raise exception 'Only housekeeping and managers can assign cleaning tasks' using errcode = '42501';
  end if;
  select * into t from housekeeping_tasks where id = p_task_id for update;
  if t.id is null then raise exception 'Task not found' using errcode = 'P0001'; end if;
  if t.status in ('cleaned', 'ready', 'cancelled') then
    raise exception 'This task is already finished (%)', t.status using errcode = 'P0001';
  end if;

  if nullif(trim(coalesce(p_assignee_name, '')), '') is not null then
    v_assignee := public.hk_staff_id_by_name(p_assignee_name);
  end if;
  if not v_is_mgr then
    if v_assignee is distinct from auth.uid() then
      raise exception 'Housekeepers can only assign tasks to themselves' using errcode = '42501';
    end if;
    if t.assignee_id is not null and t.assignee_id <> auth.uid() then
      raise exception 'This task is already assigned to someone else' using errcode = '42501';
    end if;
  end if;

  if v_assignee is not distinct from t.assignee_id then
    return json_build_object('task_id', t.id, 'status', t.status, 'changed', false);
  end if;

  update housekeeping_tasks
     set assignee_id = v_assignee,
         assigned_at = case when v_assignee is null then null else now() end,
         status      = case when v_assignee is null and status = 'assigned' then 'unassigned'
                            when v_assignee is not null and status = 'unassigned' then 'assigned'
                            else status end,
         activity    = activity || public.hk_append_events(p_events)
   where id = t.id returning * into t;
  return json_build_object('task_id', t.id, 'status', t.status, 'changed', true);
end $$;

-- 5. save task progress: start, cancel, checklist ticks, item notes, notes -----------------------------
-- p_status may be unassigned | assigned | in_progress | cancelled (finishing uses hk_complete_task).
-- Null arguments leave that field as it is. A housekeeper may only touch tasks assigned to them.
create or replace function public.hk_save_task(
  p_task_id    uuid,
  p_status     text  default null,
  p_checklist  jsonb default null,
  p_item_notes jsonb default null,
  p_notes      jsonb default null,
  p_events     text[] default '{}'
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_is_mgr boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_status text := nullif(lower(trim(coalesce(p_status, ''))), '');
  t public.housekeeping_tasks;
begin
  if not public.has_staff_role(array['owner','manager','housekeeping']::public.staff_role[]) then
    raise exception 'Only housekeeping and managers can update cleaning tasks' using errcode = '42501';
  end if;
  select * into t from housekeeping_tasks where id = p_task_id for update;
  if t.id is null then raise exception 'Task not found' using errcode = 'P0001'; end if;
  if not v_is_mgr and t.assignee_id is distinct from auth.uid() then
    raise exception 'This task is not assigned to you' using errcode = '42501';
  end if;

  if v_status is not null and v_status not in ('unassigned', 'assigned', 'in_progress', 'cancelled') then
    raise exception 'Use the complete action to finish a task (status: %)', p_status using errcode = 'P0001';
  end if;
  if p_checklist is not null and (jsonb_typeof(p_checklist) <> 'array' or jsonb_array_length(p_checklist) > 50) then
    raise exception 'Checklist must be a list of up to 50 ticks' using errcode = 'P0001';
  end if;
  if p_item_notes is not null and (jsonb_typeof(p_item_notes) <> 'array' or jsonb_array_length(p_item_notes) > 50
                                   or octet_length(p_item_notes::text) > 20000) then
    raise exception 'Item notes are too long' using errcode = 'P0001';
  end if;
  if p_notes is not null and (jsonb_typeof(p_notes) <> 'array' or jsonb_array_length(p_notes) > 200
                              or octet_length(p_notes::text) > 50000) then
    raise exception 'Notes are too long' using errcode = 'P0001';
  end if;

  update housekeeping_tasks set
      checklist    = coalesce(p_checklist, checklist),
      item_notes   = coalesce(p_item_notes, item_notes),
      notes        = coalesce(p_notes, notes),
      status       = coalesce(v_status, status),
      assignee_id  = case when v_status = 'unassigned' then null else assignee_id end,
      assigned_at  = case when v_status = 'unassigned' then null else assigned_at end,
      started_at   = case when v_status = 'in_progress' then coalesce(started_at, now()) else started_at end,
      -- stepping back from cleaned/ready (undo) reopens the task
      completed_at = case when v_status in ('unassigned', 'assigned', 'in_progress') then null else completed_at end,
      activity     = activity || public.hk_append_events(p_events)
   where id = t.id returning * into t;

  perform public.hk_sync_unit(t.unit_id, t.status);
  return json_build_object('task_id', t.id, 'status', t.status, 'changed', true);
end $$;

-- 6. complete task: the clean is done -> room is "cleaned" (awaiting inspection) or "ready" -----------------
-- All checklist items must be ticked. Updates the unit as the function owner, because housekeepers
-- cannot update `units` themselves.
create or replace function public.hk_complete_task(
  p_task_id uuid,
  p_ready   boolean default false,
  p_events  text[] default '{}'
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_is_mgr boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_target text := case when coalesce(p_ready, false) then 'ready' else 'cleaned' end;
  t public.housekeeping_tasks;
begin
  if not public.has_staff_role(array['owner','manager','housekeeping']::public.staff_role[]) then
    raise exception 'Only housekeeping and managers can complete cleaning tasks' using errcode = '42501';
  end if;
  select * into t from housekeeping_tasks where id = p_task_id for update;
  if t.id is null then raise exception 'Task not found' using errcode = 'P0001'; end if;
  if not v_is_mgr and t.assignee_id is distinct from auth.uid() then
    raise exception 'This task is not assigned to you' using errcode = '42501';
  end if;
  if t.status = 'cancelled' then
    raise exception 'This task was cancelled' using errcode = 'P0001';
  end if;
  if t.status = v_target then
    return json_build_object('task_id', t.id, 'status', t.status, 'changed', false);
  end if;
  if jsonb_typeof(t.checklist) <> 'array' or jsonb_array_length(t.checklist) = 0
     or exists (select 1 from jsonb_array_elements(t.checklist) e where e <> 'true'::jsonb) then
    raise exception 'Tick every checklist item before completing the task' using errcode = 'P0001';
  end if;

  update housekeeping_tasks
     set status = v_target, completed_at = coalesce(completed_at, now()),
         activity = activity || public.hk_append_events(p_events)
   where id = t.id returning * into t;

  perform public.hk_sync_unit(t.unit_id, t.status);
  return json_build_object('task_id', t.id, 'status', t.status, 'changed', true,
                           'unit_status', (select status from units where id = t.unit_id));
end $$;

-- 7. set the unit's status / block ---------------------------------------------------------------------------
-- Blocking statuses (out_of_service, maintenance, house_use) need a reason and record when.
-- Any other status clears the reason. Check-in/out set 'occupied'/'dirty' themselves, so
-- 'occupied' cannot be set here.
--   owner, manager : any status
--   maintenance    : may take a unit out of service / into maintenance only
--   housekeeping   : dirty, cleaning, cleaned, ready, on units that are not blocked or occupied
create or replace function public.set_unit_block(
  p_unit_id uuid,
  p_status  text,
  p_reason  text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_is_mgr boolean := public.has_staff_role(array['owner','manager']::public.staff_role[]);
  v_status text := lower(trim(coalesce(p_status, '')));
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_blocking boolean;
  u public.units;
begin
  if not public.has_staff_role(array['owner','manager','maintenance','housekeeping']::public.staff_role[]) then
    raise exception 'You cannot change a unit''s status' using errcode = '42501';
  end if;
  if v_status not in ('ready', 'dirty', 'cleaning', 'cleaned', 'maintenance', 'out_of_service', 'house_use', 'day_use') then
    raise exception 'Unknown unit status: %', p_status using errcode = 'P0001';
  end if;
  v_blocking := v_status in ('out_of_service', 'maintenance', 'house_use');

  select * into u from units where id = p_unit_id for update;
  if u.id is null then raise exception 'Unit not found' using errcode = 'P0001'; end if;

  if not v_is_mgr then
    if public.has_staff_role(array['maintenance']::public.staff_role[]) and v_status in ('out_of_service', 'maintenance') then
      null; -- allowed
    elsif public.has_staff_role(array['housekeeping']::public.staff_role[])
          and v_status in ('dirty', 'cleaning', 'cleaned', 'ready')
          and coalesce(u.status, '') not in ('out_of_service', 'maintenance', 'house_use', 'occupied') then
      null; -- allowed
    else
      raise exception 'You cannot set this unit to %', v_status using errcode = '42501';
    end if;
  end if;
  if v_blocking and (v_reason is null or char_length(v_reason) < 3) then
    raise exception 'Give a reason for taking the unit out of sale (at least 3 characters)' using errcode = 'P0001';
  end if;

  update units
     set status       = v_status,
         block_reason = case when v_blocking then v_reason end,
         blocked_at   = case when v_blocking then coalesce(case when status = v_status then blocked_at end, now()) end
   where id = u.id;
  return json_build_object('unit_id', u.id, 'status', v_status, 'changed', u.status is distinct from v_status);
end $$;

-- 8. keys ---------------------------------------------------------------------------------------------------
-- Records how many keys are out, who holds them, and any lost key note. Null text clears the note.
create or replace function public.record_unit_keys(
  p_unit_id   uuid,
  p_keys      integer,
  p_key_guest text default null,
  p_lost_key  text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  u public.units;
begin
  if not public.has_staff_role(array['owner','manager','reception','housekeeping']::public.staff_role[]) then
    raise exception 'You cannot record keys' using errcode = '42501';
  end if;
  if p_keys is null or p_keys < 0 or p_keys > 20 then
    raise exception 'Number of keys must be between 0 and 20' using errcode = 'P0001';
  end if;
  select * into u from units where id = p_unit_id for update;
  if u.id is null then raise exception 'Unit not found' using errcode = 'P0001'; end if;

  update units
     set keys      = p_keys,
         key_guest = nullif(left(trim(coalesce(p_key_guest, '')), 200), ''),
         lost_key  = nullif(left(trim(coalesce(p_lost_key, '')), 200), '')
   where id = u.id;
  return json_build_object('unit_id', u.id, 'keys', p_keys, 'changed', true);
end $$;

-- 9. Grants ---------------------------------------------------------------------------------------------------
revoke execute on function public.hk_create_task(uuid, uuid, text, boolean, text, text, text[]) from public, anon;
revoke execute on function public.hk_assign_task(uuid, text, text[]) from public, anon;
revoke execute on function public.hk_save_task(uuid, text, jsonb, jsonb, jsonb, text[]) from public, anon;
revoke execute on function public.hk_complete_task(uuid, boolean, text[]) from public, anon;
revoke execute on function public.set_unit_block(uuid, text, text) from public, anon;
revoke execute on function public.record_unit_keys(uuid, integer, text, text) from public, anon;
grant execute on function public.hk_create_task(uuid, uuid, text, boolean, text, text, text[]) to authenticated;
grant execute on function public.hk_assign_task(uuid, text, text[]) to authenticated;
grant execute on function public.hk_save_task(uuid, text, jsonb, jsonb, jsonb, text[]) to authenticated;
grant execute on function public.hk_complete_task(uuid, boolean, text[]) to authenticated;
grant execute on function public.set_unit_block(uuid, text, text) to authenticated;
grant execute on function public.record_unit_keys(uuid, integer, text, text) to authenticated;

commit;
