-- NOT APPLIED. Phase 4: Paystack payout matching (reconciliation), the key anti-theft check.
--
-- Every payout Paystack sends to the inn's bank or MoMo wallet must equal the confirmed Paystack payments in the app,
-- minus Paystack's fees. The Edge Function paystack-sync (service role) copies Paystack's own records into the tables
-- below; the app then compares them with public.payments (src/features/reconciliation/match.ts). Nothing here moves
-- money, changes a bill, or touches public.payments.
--
-- Requires, applied before this one: phase1_roles_and_audit (has_staff_role, audit_row), phase3_paystack (payments
-- columns via_paystack, paystack_id, channel). One transaction for the tables and functions. Safe to re-run.
--
-- What it does
--   1. paystack_settlements        one row per Paystack payout (settlement). Amounts in pesewas, as Paystack sends them.
--      paystack_settlement_items   one row per transaction inside a payout.
--      paystack_transactions       successful Paystack transactions of the last few weeks, settled or not, so a payment
--                                  Paystack took but the app never marked paid (missed webhook) still shows up.
--      paystack_sync_runs          one row per sync: who or what started it, when, how it went.
--      Owner, manager and finance can READ them. Nobody but the service role writes. No deletes for anyone.
--      The audit_row trigger records every insert and every real change (an unchanged re-sync writes nothing).
--   2. paystack_sync_begin(p_source): starts a sync run. From the app ("Check now"): owner, manager or finance only,
--      at most once a minute. From the schedule: service role only. Returns the run id.
--      paystack_sync_finish(...): service role only. Closes the run with counts or the error.
--   3. The daily schedule (06:30) is a separate file, phase4_reconciliation_schedule.sql, applied after the Edge
--      Function paystack-sync is deployed.
--
-- No customer details (names, emails, phone numbers, card data) from Paystack are stored: only ids, references,
-- amounts, fees, currency, status, channel and dates.

begin;

-- 1. Tables ----------------------------------------------------------------------------------------------------------
create table if not exists public.paystack_settlements (
  id                text primary key,                     -- Paystack settlement id
  status            text not null,                        -- success / processing / pending / failed
  currency          text not null default 'GHS',
  total_processed   bigint,                               -- pesewas: what guests paid in this payout
  total_fees        bigint,                               -- pesewas: Paystack's fees
  deductions        bigint,                               -- pesewas: anything else Paystack took off (refunds, disputes)
  total_amount      bigint,                               -- pesewas
  effective_amount  bigint,                               -- pesewas: what reached the bank
  settlement_date   timestamptz,
  settled_by        text,
  item_count        integer not null default 0,           -- items we have copied
  item_total        integer,                              -- items Paystack says the payout has
  first_seen_at     timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists public.paystack_settlement_items (
  id             text primary key,                        -- Paystack transaction id
  settlement_id  text not null references public.paystack_settlements (id),
  reference      text not null,
  amount         bigint not null,                         -- pesewas the guest paid
  fees           bigint,                                  -- pesewas
  currency       text not null default 'GHS',
  status         text,
  channel        text,
  paid_at        timestamptz,
  first_seen_at  timestamptz not null default now()
);
create index if not exists paystack_settlement_items_settlement_idx on public.paystack_settlement_items (settlement_id);
create index if not exists paystack_settlement_items_reference_idx on public.paystack_settlement_items (lower(btrim(reference)));

create table if not exists public.paystack_transactions (
  id             text primary key,                        -- Paystack transaction id
  reference      text not null,
  amount         bigint not null,
  fees           bigint,
  currency       text not null default 'GHS',
  status         text not null,
  channel        text,
  paid_at        timestamptz,
  first_seen_at  timestamptz not null default now()
);
create index if not exists paystack_transactions_reference_idx on public.paystack_transactions (lower(btrim(reference)));
create index if not exists paystack_transactions_paid_at_idx on public.paystack_transactions (paid_at);

create table if not exists public.paystack_sync_runs (
  id            bigserial primary key,
  source        text not null check (source in ('app', 'schedule')),
  started_by    uuid references public.staff (id),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  ok            boolean,
  settlements   integer,
  items         integer,
  transactions  integer,
  error         text
);
create index if not exists paystack_sync_runs_started_idx on public.paystack_sync_runs (started_at desc);

do $$
declare t text;
begin
  foreach t in array array['paystack_settlements','paystack_settlement_items','paystack_transactions','paystack_sync_runs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('revoke all on public.%I from service_role', t);
    execute format('grant select, insert, update on public.%I to service_role', t);  -- never delete
    execute format('drop policy if exists "Owner, manager and finance read" on public.%I', t);
    execute format('create policy "Owner, manager and finance read" on public.%I for select to authenticated
                    using (public.has_staff_role(array[''owner'',''manager'',''finance'']::public.staff_role[]))', t);
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;
grant usage on sequence public.paystack_sync_runs_id_seq to service_role;

-- 2. Start and finish a sync run ---------------------------------------------------------------------------------------
create or replace function public.paystack_sync_begin(p_source text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
begin
  if p_source = 'schedule' then
    if coalesce(auth.role(), '') <> 'service_role' then
      raise exception 'Only the schedule can start a scheduled check' using errcode = '42501';
    end if;
  elsif p_source = 'app' then
    if not public.has_staff_role(array['owner','manager','finance']::public.staff_role[]) then
      raise exception 'Only finance staff, managers and owners can check Paystack payouts' using errcode = '42501';
    end if;
    if exists (select 1 from public.paystack_sync_runs
                where source = 'app' and started_at > now() - interval '1 minute') then
      raise exception 'A check was started less than a minute ago. Wait a moment and look again.' using errcode = 'P0001';
    end if;
  else
    raise exception 'Unknown source' using errcode = 'P0001';
  end if;

  insert into public.paystack_sync_runs (source, started_by)
  values (p_source, case when p_source = 'app' then auth.uid() end)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.paystack_sync_finish(
  p_run_id       bigint,
  p_ok           boolean,
  p_settlements  integer,
  p_items        integer,
  p_transactions integer,
  p_error        text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can finish a check' using errcode = '42501';
  end if;
  update public.paystack_sync_runs
     set finished_at = now(), ok = p_ok, settlements = p_settlements, items = p_items,
         transactions = p_transactions, error = left(nullif(btrim(coalesce(p_error, '')), ''), 300)
   where id = p_run_id and finished_at is null;
end $$;

revoke execute on function public.paystack_sync_begin(text) from public, anon;
grant  execute on function public.paystack_sync_begin(text) to authenticated, service_role;
revoke execute on function public.paystack_sync_finish(bigint, boolean, integer, integer, integer, text) from public, anon, authenticated;
grant  execute on function public.paystack_sync_finish(bigint, boolean, integer, integer, integer, text) to service_role;

commit;

-- 3. The daily schedule is in phase4_reconciliation_schedule.sql (apply after the Edge Function is deployed).
