-- OPTIONAL, NOT APPLIED. Phase 3: remember which "Needs your attention" items each person has marked Seen,
-- so it follows them from phone to laptop. Until this is applied the app keeps it in the browser only.
-- Requires phase1_roles_and_audit.sql. Safe to re-run.
--
-- The app item ids are stable text such as 'checkout:<reservation id>' or 'shift:<id>'.
-- To switch on: apply this, then change useSeenItems in src/features/attention/AttentionList.tsx
-- to read and upsert this table (RLS below lets a person touch only their own rows).

begin;

create table if not exists public.attention_seen (
  user_id  uuid not null default auth.uid() references public.staff (id) on delete cascade,
  item_id  text not null check (char_length(item_id) between 1 and 200),
  seen_at  timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.attention_seen enable row level security;
revoke all on public.attention_seen from anon, authenticated;
grant select, insert on public.attention_seen to authenticated;

drop policy if exists "Read own seen marks" on public.attention_seen;
create policy "Read own seen marks" on public.attention_seen for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Mark own items seen" on public.attention_seen;
create policy "Mark own items seen" on public.attention_seen for insert to authenticated
  with check (user_id = auth.uid()
              and public.has_staff_role(array['owner','manager','finance']::public.staff_role[]));

-- If the list ever gets slow in the browser, move the building of items into a view:
-- the sources are the same tables listed in src/lib/api/attention.ts (reservations, reservation_events,
-- maintenance_issues, units, night_audits, cash_shifts, audit_log). A SECURITY INVOKER view per
-- source plus a union keeps RLS in force; not needed at under 15 rooms.

commit;
