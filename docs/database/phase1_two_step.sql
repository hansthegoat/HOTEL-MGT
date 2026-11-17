-- Phase 1: server-side enforcement of two-step sign-in.
-- Owner, Manager and Finance powers count only in a session that passed the authenticator-code
-- step (JWT claim aal = 'aal2'). A password-only session keeps that person's other roles
-- (e.g. Reception) but none of the privileged ones.
--
-- APPLY ONLY AFTER every owner has set up two-step sign-in in the app, otherwise owners lose
-- their owner powers until they do (they can still sign in and set it up).
-- Requires phase1_roles_and_audit.sql. Safe to re-run.

begin;

create or replace function public.has_staff_role(roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.staff s, unnest(s.roles) as held(role)
    where s.id = auth.uid()
      and held.role = any (has_staff_role.roles)
      and (
        held.role not in ('owner', 'manager', 'finance')
        or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      )
  );
$$;

commit;
