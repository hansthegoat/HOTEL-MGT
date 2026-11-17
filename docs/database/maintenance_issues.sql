-- Maintenance issues for Megalos Charis Inn HMS
-- Run once in the Supabase SQL editor (or ask Lovable to apply it if Lovable manages this database).
-- Safe to re-run: every statement is idempotent.
--
-- Assumes existing tables: properties(id), units(id, property_id, status), staff(id = auth user id, full_name, role).

-- 1. Human-readable ids (M-001, M-002, ...) so the UI keeps its "Issue #045" labels
create sequence if not exists public.maintenance_issue_seq start 1;

create table if not exists public.maintenance_issues (
  id                   text primary key
                         default ('M-' || lpad(nextval('public.maintenance_issue_seq')::text, 3, '0')),
  property_id          uuid not null references public.properties (id) on delete cascade,
  unit_id              uuid not null references public.units (id) on delete cascade,
  category             text not null check (category in
                         ('Air conditioning', 'Plumbing', 'Electrical', 'Furniture', 'Cleanliness', 'Other')),
  priority             text not null default 'normal' check (priority in ('low', 'normal', 'high', 'critical')),
  status               text not null default 'new' check (status in
                         ('new', 'assigned', 'in_progress', 'blocked', 'resolved', 'cancelled')),
  blocking             boolean not null default false,
  description          text not null check (char_length(description) between 10 and 500),
  reporter_id          uuid references public.staff (id) on delete set null default auth.uid(),
  reporter_name        text not null,
  reported_by_housekeeping boolean not null default false,
  assignee_name        text,
  resolution           text,
  resolved_at          timestamptz,
  previous_unit_status text,
  notes                jsonb not null default '[]'::jsonb,
  photos               jsonb not null default '[]'::jsonb,
  activity             jsonb not null default '[]'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists maintenance_issues_unit_idx on public.maintenance_issues (unit_id);
create index if not exists maintenance_issues_status_idx on public.maintenance_issues (status);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists maintenance_issues_touch on public.maintenance_issues;
create trigger maintenance_issues_touch before update on public.maintenance_issues
  for each row execute function public.touch_updated_at();

-- 2. Row level security: only signed-in users with a staff profile can see or change issues
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where id = auth.uid());
$$;

alter table public.maintenance_issues enable row level security;

drop policy if exists "staff read issues" on public.maintenance_issues;
create policy "staff read issues" on public.maintenance_issues
  for select to authenticated using (public.is_staff());

drop policy if exists "staff report issues" on public.maintenance_issues;
create policy "staff report issues" on public.maintenance_issues
  for insert to authenticated with check (public.is_staff() and reporter_id = auth.uid());

drop policy if exists "staff update issues" on public.maintenance_issues;
create policy "staff update issues" on public.maintenance_issues
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
-- No delete policy: issues are cancelled, never deleted.

-- 3. Report an issue and (optionally) block the unit in ONE transaction.
--    security definer: housekeeping/maintenance staff may not update `units` directly
--    (only owner/manager can), so the function checks staff membership itself.
create or replace function public.report_maintenance_issue(
  p_unit_id     uuid,
  p_category    text,
  p_priority    text,
  p_blocking    boolean,
  p_description text,
  p_photos      jsonb default '[]'::jsonb
) returns public.maintenance_issues
language plpgsql security definer set search_path = public as $$
declare
  v_staff  public.staff;
  v_unit   public.units;
  v_issue  public.maintenance_issues;
  v_now    timestamptz := now();
begin
  select * into v_staff from public.staff where id = auth.uid();
  if v_staff.id is null then
    raise exception 'Only staff can report issues' using errcode = '42501';
  end if;

  select * into v_unit from public.units where id = p_unit_id for update;
  if v_unit.id is null then
    raise exception 'Unit not found' using errcode = 'P0002';
  end if;

  insert into public.maintenance_issues (
    property_id, unit_id, category, priority, blocking, description,
    reporter_id, reporter_name, reported_by_housekeeping, previous_unit_status, photos, activity
  ) values (
    v_unit.property_id, v_unit.id, p_category, lower(p_priority), p_blocking, trim(p_description),
    v_staff.id, v_staff.full_name, v_staff.role::text = 'housekeeping', v_unit.status,
    coalesce(p_photos, '[]'::jsonb),
    jsonb_build_array(jsonb_build_object('text', 'Reported by ' || v_staff.full_name, 'at', v_now))
  ) returning * into v_issue;

  if p_blocking then
    update public.units set status = 'out_of_service' where id = v_unit.id;
  end if;

  return v_issue;
end $$;

revoke execute on function public.report_maintenance_issue(uuid, text, text, boolean, text, jsonb) from public, anon;
grant execute on function public.report_maintenance_issue(uuid, text, text, boolean, text, jsonb) to authenticated;

-- 4. Read access for the rest of the schema is tightened in security_hardening.sql.
--    units.status is plain text (no CHECK), so 'out_of_service' is accepted.
