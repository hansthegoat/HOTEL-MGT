-- DRY RUN for phase4_reconciliation.sql. Everything is rolled back: nothing stays in the database.
-- Run the whole file in one go (SQL editor or `supabase db query --remote=... -f`). It applies the script's body,
-- makes pretend staff and Paystack rows, prints PASS / FAIL lines, then rolls back.
--
-- The body of phase4_reconciliation.sql is copied in below (keep the two in step if either changes).

begin;

-- ===== copy of phase4_reconciliation.sql (between its begin; and commit;) =====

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

-- ===== end of copy =====

create temp table _results (n serial, check_name text, pass boolean, detail text) on commit drop;
grant all on _results to authenticated, service_role;
grant usage, select on sequence _results_n_seq to authenticated, service_role;

-- Pretend people: a finance person (aal2), a receptionist, a finance person without two-step.
insert into auth.users (id, email, aud, role)
values ('00000000-0000-4000-a000-0000000000f1', 'dry-finance@example.invalid', 'authenticated', 'authenticated'),
       ('00000000-0000-4000-a000-0000000000f2', 'dry-reception@example.invalid', 'authenticated', 'authenticated');
insert into public.staff (id, property_id, full_name, role, roles, active)
select '00000000-0000-4000-a000-0000000000f1'::uuid, (select id from public.properties limit 1), 'Dry Finance', 'finance'::public.staff_role, array['finance']::public.staff_role[], true
union all
select '00000000-0000-4000-a000-0000000000f2'::uuid, (select id from public.properties limit 1), 'Dry Reception', 'reception'::public.staff_role, array['reception']::public.staff_role[], true;

-- 1. Service role writes Paystack rows ------------------------------------------------------------------------------
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.paystack_settlements (id, status, currency, total_processed, total_fees, total_amount, effective_amount, settlement_date, item_count, item_total)
values ('dry-st-1', 'success', 'GHS', 10000, 195, 9805, 9805, now() - interval '1 day', 1, 1);
insert into public.paystack_settlement_items (id, settlement_id, reference, amount, fees, currency, status, channel, paid_at)
values ('dry-tx-1', 'dry-st-1', 'MCI-PS-DRYRUN000001', 10000, 195, 'GHS', 'success', 'mobile_money', now() - interval '2 days');
insert into public.paystack_transactions (id, reference, amount, fees, currency, status, channel, paid_at)
values ('dry-tx-1', 'MCI-PS-DRYRUN000001', 10000, 195, 'GHS', 'success', 'mobile_money', now() - interval '2 days');

-- Upsert the same row again (what every re-sync does): no new audit entry for an unchanged row.
do $$
declare before_n bigint; after_n bigint;
begin
  select count(*) into before_n from public.audit_log where table_name = 'paystack_settlements' and row_id = 'dry-st-1';
  insert into public.paystack_settlements (id, status, currency, total_processed, total_fees, total_amount, effective_amount, settlement_date, item_count, item_total)
  select id, status, currency, total_processed, total_fees, total_amount, effective_amount, settlement_date, item_count, item_total
    from public.paystack_settlements where id = 'dry-st-1'
  on conflict (id) do update set status = excluded.status, total_processed = excluded.total_processed;
  select count(*) into after_n from public.audit_log where table_name = 'paystack_settlements' and row_id = 'dry-st-1';
  insert into _results (check_name, pass, detail) values ('insert is audited', before_n = 1, before_n::text);
  insert into _results (check_name, pass, detail) values ('unchanged re-sync writes no audit row', after_n = before_n, after_n::text);
end $$;

do $$
begin
  begin
    delete from public.paystack_settlement_items where id = 'dry-tx-1';
    insert into _results (check_name, pass, detail) values ('service role cannot delete', false, 'delete worked');
  exception when insufficient_privilege then
    insert into _results (check_name, pass, detail) values ('service role cannot delete', true, sqlerrm);
  end;
end $$;

do $$
declare v bigint;
begin
  v := public.paystack_sync_begin('schedule');
  perform public.paystack_sync_finish(v, true, 1, 1, 1, null);
  insert into _results (check_name, pass, detail)
  select 'schedule run starts and finishes', ok and finished_at is not null, id::text from public.paystack_sync_runs where id = v;
end $$;

reset role;

-- 2. Finance person with two-step -------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f1","role":"authenticated","aal":"aal2"}', true);

do $$
declare v bigint; n int;
begin
  select count(*) into n from public.paystack_settlement_items where id = 'dry-tx-1';
  insert into _results (check_name, pass, detail) values ('finance reads payout items', n = 1, n::text);

  v := public.paystack_sync_begin('app');
  insert into _results (check_name, pass, detail) values ('finance can start Check now', v is not null, v::text);

  begin
    perform public.paystack_sync_begin('app');
    insert into _results (check_name, pass, detail) values ('second Check now within a minute is refused', false, 'allowed');
  exception when sqlstate 'P0001' then
    insert into _results (check_name, pass, detail) values ('second Check now within a minute is refused', true, sqlerrm);
  end;

  begin
    perform public.paystack_sync_begin('schedule');
    insert into _results (check_name, pass, detail) values ('finance cannot pretend to be the schedule', false, 'allowed');
  exception when insufficient_privilege then
    insert into _results (check_name, pass, detail) values ('finance cannot pretend to be the schedule', true, sqlerrm);
  end;

  begin
    perform public.paystack_sync_finish(v, true, 0, 0, 0, null);
    insert into _results (check_name, pass, detail) values ('finance cannot finish a run', false, 'allowed');
  exception when insufficient_privilege then
    insert into _results (check_name, pass, detail) values ('finance cannot finish a run', true, sqlerrm);
  end;

  begin
    insert into public.paystack_settlements (id, status) values ('dry-st-fake', 'success');
    insert into _results (check_name, pass, detail) values ('finance cannot write a payout', false, 'allowed');
  exception when insufficient_privilege then
    insert into _results (check_name, pass, detail) values ('finance cannot write a payout', true, sqlerrm);
  end;

  begin
    update public.paystack_settlement_items set amount = 1 where id = 'dry-tx-1';
    insert into _results (check_name, pass, detail) values ('finance cannot change a payout item', false, 'allowed');
  exception when insufficient_privilege then
    insert into _results (check_name, pass, detail) values ('finance cannot change a payout item', true, sqlerrm);
  end;
end $$;

-- 3. Finance person WITHOUT two-step, and a receptionist: see nothing, start nothing --------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f1","role":"authenticated","aal":"aal1"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.paystack_settlements;
  insert into _results (check_name, pass, detail) values ('finance without two-step reads nothing', n = 0, n::text);
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f2","role":"authenticated","aal":"aal2"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.paystack_settlement_items;
  insert into _results (check_name, pass, detail) values ('reception reads nothing', n = 0, n::text);
  begin
    perform public.paystack_sync_begin('app');
    insert into _results (check_name, pass, detail) values ('reception cannot start Check now', false, 'allowed');
  exception when insufficient_privilege then
    insert into _results (check_name, pass, detail) values ('reception cannot start Check now', true, sqlerrm);
  end;
end $$;

reset role;

select n, case when pass then 'PASS' else 'FAIL' end as result, check_name, detail from _results order by n;
select case when bool_and(pass) then 'ALL PASS' else 'SOME FAILED' end as summary, count(*) as checks from _results;

rollback;
