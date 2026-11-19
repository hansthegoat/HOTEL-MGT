-- Phase 4: housekeeping and maintenance on budget phones with poor signal.  NOT YET APPLIED.
-- Requires phase1_roles_and_audit.sql (has_staff_role, is_staff, audit_row), phase2_housekeeping.sql
-- (hk_* functions), maintenance_issues.sql (report_maintenance_issue) and phase3_lockdown_partA.sql
-- (mi_* functions). One transaction. Safe to re-run. Purely additive: nothing existing changes.
--
-- WHAT THIS ADDS
--   1. offline_requests: every change sent from the phone's waiting list carries a client-made id.
--      The server remembers the answer for that id, so a repeat (signal dropped after the server
--      saved but before the phone heard back) is answered from memory and never done twice.
--   2. hk_offline_apply: start / tick / note / finish a cleaning job, once per client id, and only if
--      nobody else changed the same thing meanwhile. If someone did, the server's version is kept
--      and the phone is told in plain words (the answer has conflict = true; nothing is changed).
--   3. mi_report_offline: report a fault once per client id (report_maintenance_issue is not
--      idempotent on its own: every call makes a new issue number).
--   4. issue_photos + the private "issue-photos" storage bucket. Path: <property>/<issue>/<uuid>.jpg.
--      The phone first registers the photo (mi_attach_photo), then uploads the file. Storage lets a
--      person upload only to a path they registered; reading needs a signed link (the bucket is
--      private). Nothing is ever deleted or overwritten: a manager hides a mistaken photo with a
--      reason (mi_hide_photo).
--
-- STORAGE POLICIES: the two "create policy ... on storage.objects" statements need the right to add
-- policies to storage.objects. On hosted Supabase the SQL editor normally has it. If this script
-- stops with "must be owner of table objects", run the file without section 6b, then add the two
-- policies in Dashboard > Storage > Policies (bucket issue-photos) using the exact expressions below.
--
-- ERRORS: messages meant for people use SQLSTATE P0001 (the app shows the text as written);
-- 42501 = not allowed.

begin;

-- 1. Remembered answers for client ids ------------------------------------------------------------------
create table if not exists public.offline_requests (
  request_id uuid primary key,
  staff_id   uuid not null references public.staff (id),
  action     text not null,
  target     text,
  result     jsonb,
  created_at timestamptz not null default now()
);
alter table public.offline_requests enable row level security;
revoke all on public.offline_requests from public, anon, authenticated;
-- No policies: only the functions below (security definer) read or write it.

-- Returns the remembered answer for this client id, or null when it is new (and then claims it).
-- A concurrent second copy of the same id waits on the primary key until the first one commits.
create or replace function public.offline_claim(p_request_id uuid, p_action text, p_target text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.offline_requests;
  v_new uuid;
begin
  if p_request_id is null then
    raise exception 'A request id is required' using errcode = 'P0001';
  end if;
  insert into public.offline_requests (request_id, staff_id, action, target)
  values (p_request_id, auth.uid(), p_action, p_target)
  on conflict (request_id) do nothing
  returning request_id into v_new;
  if v_new is not null then return null; end if;

  select * into r from public.offline_requests where request_id = p_request_id;
  if r.staff_id is distinct from auth.uid() or r.action <> p_action then
    raise exception 'This request id was already used for something else' using errcode = 'P0001';
  end if;
  return coalesce(r.result, '{}'::jsonb) || jsonb_build_object('repeat', true);
end $$;

create or replace function public.offline_remember(p_request_id uuid, p_result jsonb) returns jsonb
language sql security definer set search_path = public as $$
  update public.offline_requests set result = p_result where request_id = p_request_id;
  select p_result;
$$;

revoke execute on function public.offline_claim(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.offline_remember(uuid, jsonb) from public, anon, authenticated;

-- 2. Cleaning jobs from the phone's waiting list --------------------------------------------------------
-- p_action: 'save' (status in_progress / checklist / item notes / notes) or 'complete'.
-- p_base:   what the phone saw before the change, for the fields it changes
--           ({status, checklist, item_notes, notes}). If the server's value differs, someone else
--           changed it meanwhile: nothing is changed and the answer says so (conflict = true).
-- p_args:   save: {status?, checklist?, item_notes?, notes?, events?}; complete: {ready, events?}.
-- Rules (who may change which job) are the hk_* functions' own; a refusal from them is also
-- returned as conflict = true with its message, so the phone can drop the change and say why.
create or replace function public.hk_offline_apply(
  p_request_id uuid,
  p_action     text,
  p_task_id    uuid,
  p_base       jsonb default '{}'::jsonb,
  p_args       jsonb default '{}'::jsonb
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_prev   jsonb;
  v_res    jsonb;
  v_base   jsonb := coalesce(p_base, '{}'::jsonb);
  v_args   jsonb := coalesce(p_args, '{}'::jsonb);
  v_events text[];
  v_room   text;
  t        public.housekeeping_tasks;
begin
  if not exists (select 1 from public.staff where id = auth.uid() and active) then
    raise exception 'Only active staff can update cleaning jobs' using errcode = '42501';
  end if;
  if p_action not in ('save', 'complete') then
    raise exception 'Unknown action: %', p_action using errcode = 'P0001';
  end if;

  v_prev := public.offline_claim(p_request_id, 'hk_' || p_action, p_task_id::text);
  if v_prev is not null then return v_prev::json; end if;

  select * into t from public.housekeeping_tasks where id = p_task_id for update;
  if t.id is null then
    return public.offline_remember(p_request_id, jsonb_build_object(
      'task_id', p_task_id, 'conflict', true, 'changed', false,
      'message', 'This cleaning job no longer exists.'))::json;
  end if;
  select name into v_room from public.units where id = t.unit_id;

  if (v_base ? 'status' and t.status is distinct from v_base ->> 'status')
     or (v_base ? 'checklist' and t.checklist is distinct from v_base -> 'checklist')
     or (v_base ? 'item_notes' and t.item_notes is distinct from v_base -> 'item_notes')
     or (v_base ? 'notes' and t.notes is distinct from v_base -> 'notes') then
    return public.offline_remember(p_request_id, jsonb_build_object(
      'task_id', t.id, 'status', t.status, 'conflict', true, 'changed', false,
      'message', 'Someone else changed ' || coalesce(v_room, 'this room')
                 || ' while you had no signal. Their change was kept. Check the room and do it again if needed.'))::json;
  end if;

  v_events := coalesce(array(select jsonb_array_elements_text(
                case when jsonb_typeof(v_args -> 'events') = 'array' then v_args -> 'events' else '[]'::jsonb end)), '{}');
  begin
    if p_action = 'save' then
      v_res := public.hk_save_task(t.id, v_args ->> 'status', v_args -> 'checklist', v_args -> 'item_notes',
                                   v_args -> 'notes', v_events)::jsonb;
    else
      v_res := public.hk_complete_task(t.id, coalesce((v_args ->> 'ready')::boolean, false), v_events)::jsonb;
    end if;
  exception when sqlstate 'P0001' or sqlstate '42501' then
    -- the job's own rules said no (cancelled, given to someone else...): keep the server's version
    v_res := jsonb_build_object('task_id', t.id, 'status', t.status, 'conflict', true, 'changed', false,
                                'message', coalesce(v_room, 'This room') || ': ' || sqlerrm);
  end;
  return public.offline_remember(p_request_id, v_res)::json;
end $$;

-- 3. Fault report from the phone's waiting list ---------------------------------------------------------
create or replace function public.mi_report_offline(
  p_request_id  uuid,
  p_unit_id     uuid,
  p_category    text,
  p_priority    text,
  p_blocking    boolean,
  p_description text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_prev jsonb;
  i      public.maintenance_issues;
  v_desc text := trim(coalesce(p_description, ''));
begin
  if not exists (select 1 from public.staff where id = auth.uid() and active) then
    raise exception 'Only active staff can report faults' using errcode = '42501';
  end if;
  if coalesce(p_category, '') not in ('Air conditioning', 'Plumbing', 'Electrical', 'Furniture', 'Cleanliness', 'Other') then
    raise exception 'Unknown fault type: %', p_category using errcode = 'P0001';
  end if;
  if lower(coalesce(p_priority, '')) not in ('low', 'normal', 'high', 'critical') then
    raise exception 'Unknown severity: %', p_priority using errcode = 'P0001';
  end if;
  if char_length(v_desc) not between 10 and 500 then
    raise exception 'The description must be between 10 and 500 characters' using errcode = 'P0001';
  end if;

  v_prev := public.offline_claim(p_request_id, 'mi_report', p_unit_id::text);
  if v_prev is not null then return v_prev::json; end if;

  i := public.report_maintenance_issue(p_unit_id, p_category, p_priority, coalesce(p_blocking, false), v_desc, '[]'::jsonb);
  return public.offline_remember(p_request_id, jsonb_build_object(
    'issue_id', i.id, 'property_id', i.property_id, 'status', i.status, 'changed', true))::json;
end $$;

-- 4. Photos ------------------------------------------------------------------------------------------------
create table if not exists public.issue_photos (
  id            uuid primary key default gen_random_uuid(),
  issue_id      text not null references public.maintenance_issues (id),
  property_id   uuid not null references public.properties (id),
  path          text not null unique,
  kind          text not null check (kind in ('report', 'fixed')),
  taken_by      uuid not null references public.staff (id),
  created_at    timestamptz not null default now(),
  hidden        boolean not null default false,
  hidden_by     uuid references public.staff (id),
  hidden_reason text,
  hidden_at     timestamptz
);
create index if not exists issue_photos_issue on public.issue_photos (issue_id, created_at);
alter table public.issue_photos enable row level security;
revoke all on public.issue_photos from public, anon, authenticated;
grant select on public.issue_photos to authenticated;

drop trigger if exists audit_row on public.issue_photos;
create trigger audit_row after insert or update or delete on public.issue_photos
  for each row execute function public.audit_row();

-- Who may see a photo: owner/manager always (hidden ones too, to review them); maintenance and the
-- person who took it while it is not hidden.
create or replace function public.issue_photo_readable(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.issue_photos p
     join public.staff s on s.id = auth.uid() and s.active and s.property_id = p.property_id
     where p.path = p_path
       and (public.has_staff_role(array['owner','manager']::public.staff_role[])
            or (not p.hidden and (p.taken_by = auth.uid()
                                  or public.has_staff_role(array['maintenance']::public.staff_role[])))));
$$;

-- Upload only to a path you registered yourself, that is not hidden.
create or replace function public.issue_photo_uploadable(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.issue_photos p
     join public.staff s on s.id = auth.uid() and s.active and s.property_id = p.property_id
     where p.path = p_path and p.taken_by = auth.uid() and not p.hidden);
$$;
revoke execute on function public.issue_photo_readable(text) from public, anon;
revoke execute on function public.issue_photo_uploadable(text) from public, anon;
grant execute on function public.issue_photo_readable(text) to authenticated;
grant execute on function public.issue_photo_uploadable(text) to authenticated;

drop policy if exists "staff read issue photos" on public.issue_photos;
create policy "staff read issue photos" on public.issue_photos for select to authenticated
  using (public.issue_photo_readable(path));

-- Register a photo before its upload. Same path again = same answer (safe to repeat).
-- 'report': anyone on the staff of the issue's property while the issue is open.
-- 'fixed' : maintenance, manager or owner. At most 3 shown photos of each kind per issue.
create or replace function public.mi_attach_photo(p_issue_id text, p_path text, p_kind text) returns json
language plpgsql security definer set search_path = public as $$
declare
  s  public.staff;
  i  public.maintenance_issues;
  p  public.issue_photos;
begin
  select * into s from public.staff where id = auth.uid() and active;
  if s.id is null then
    raise exception 'Only active staff can add photos' using errcode = '42501';
  end if;
  if p_kind not in ('report', 'fixed') then
    raise exception 'Unknown photo kind: %', p_kind using errcode = 'P0001';
  end if;
  select * into i from public.maintenance_issues where id = p_issue_id for update;
  if i.id is null then raise exception 'Issue not found' using errcode = 'P0001'; end if;
  if s.property_id is distinct from i.property_id then
    raise exception 'This issue belongs to another property' using errcode = '42501';
  end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> i.property_id::text
     or split_part(coalesce(p_path, ''), '/', 2) <> i.id
     or split_part(coalesce(p_path, ''), '/', 3) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
     or split_part(coalesce(p_path, ''), '/', 4) <> '' then
    raise exception 'The photo could not be attached (wrong file name)' using errcode = 'P0001';
  end if;

  select * into p from public.issue_photos where path = p_path;
  if p.id is not null then
    if p.taken_by <> s.id or p.issue_id <> i.id or p.kind <> p_kind then
      raise exception 'The photo could not be attached' using errcode = 'P0001';
    end if;
    return json_build_object('photo_id', p.id, 'path', p.path, 'changed', false);
  end if;

  if i.status = 'cancelled' then
    raise exception 'This issue was cancelled' using errcode = 'P0001';
  end if;
  if p_kind = 'fixed' and not public.has_staff_role(array['owner','manager','maintenance']::public.staff_role[]) then
    raise exception 'Only maintenance and managers can add a photo of the repair' using errcode = '42501';
  end if;
  if (select count(*) from public.issue_photos where issue_id = i.id and kind = p_kind and not hidden) >= 3 then
    raise exception 'This issue already has 3 photos of this kind' using errcode = 'P0001';
  end if;

  insert into public.issue_photos (issue_id, property_id, path, kind, taken_by)
  values (i.id, i.property_id, p_path, p_kind, s.id) returning * into p;
  update public.maintenance_issues
     set activity = activity || jsonb_build_array(jsonb_build_object(
           'text', case when p_kind = 'fixed' then 'Photo of the repair added' else 'Photo added' end
                   || ' · ' || s.full_name, 'at', now()))
   where id = i.id;
  return json_build_object('photo_id', p.id, 'path', p.path, 'changed', true);
end $$;

-- Hide a mistaken photo (never deleted). Managers and owner, with a reason.
create or replace function public.mi_hide_photo(p_photo_id uuid, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare
  s     public.staff;
  p     public.issue_photos;
  v_why text := trim(coalesce(p_reason, ''));
begin
  select * into s from public.staff where id = auth.uid() and active;
  if s.id is null or not public.has_staff_role(array['owner','manager']::public.staff_role[]) then
    raise exception 'Only a manager can hide a photo' using errcode = '42501';
  end if;
  if char_length(v_why) < 5 then
    raise exception 'Give a reason for hiding the photo (at least 5 characters)' using errcode = 'P0001';
  end if;
  select * into p from public.issue_photos where id = p_photo_id for update;
  if p.id is null or p.property_id is distinct from s.property_id then
    raise exception 'Photo not found' using errcode = 'P0001';
  end if;
  if p.hidden then
    return json_build_object('photo_id', p.id, 'changed', false);
  end if;
  update public.issue_photos
     set hidden = true, hidden_by = s.id, hidden_reason = left(v_why, 300), hidden_at = now()
   where id = p.id;
  update public.maintenance_issues
     set activity = activity || jsonb_build_array(jsonb_build_object(
           'text', 'Photo hidden: ' || left(v_why, 200) || ' · ' || s.full_name, 'at', now()))
   where id = p.issue_id;
  return json_build_object('photo_id', p.id, 'changed', true);
end $$;

-- 5. Grants for the functions the app calls -------------------------------------------------------------
revoke execute on function public.hk_offline_apply(uuid, text, uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.mi_report_offline(uuid, uuid, text, text, boolean, text) from public, anon;
revoke execute on function public.mi_attach_photo(text, text, text) from public, anon;
revoke execute on function public.mi_hide_photo(uuid, text) from public, anon;
grant execute on function public.hk_offline_apply(uuid, text, uuid, jsonb, jsonb) to authenticated;
grant execute on function public.mi_report_offline(uuid, uuid, text, text, boolean, text) to authenticated;
grant execute on function public.mi_attach_photo(text, text, text) to authenticated;
grant execute on function public.mi_hide_photo(uuid, text) to authenticated;

-- 6a. The private bucket: JPEG only, 1 MB at most (the phone sends ~300 KB) -------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('issue-photos', 'issue-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

-- 6b. Storage policies. Upload: only a path you registered. Read: see issue_photo_readable (the app
--     reads through short-lived signed links). No update or delete policy: files are never
--     overwritten or removed.
drop policy if exists "issue photos upload" on storage.objects;
create policy "issue photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'issue-photos' and public.issue_photo_uploadable(name));
drop policy if exists "issue photos read" on storage.objects;
create policy "issue photos read" on storage.objects for select to authenticated
  using (bucket_id = 'issue-photos' and public.issue_photo_readable(name));

commit;
