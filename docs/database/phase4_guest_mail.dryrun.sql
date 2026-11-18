-- DRY RUN of phase4_guest_mail.sql. Everything is ROLLED BACK at the end: nothing is kept, nothing is emailed.
-- Run with the Supabase CLI against the project (it prints PASS / FAIL per check, then the number of failures).
-- The script body below is a copy of phase4_guest_mail.sql without its own begin / commit. Keep them in step.

begin;

-- ===== phase4_guest_mail.sql body =====

create extension if not exists pg_net with schema extensions;

-- 1. The bucket -----------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 2097152, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Money staff read receipts" on storage.objects;
create policy "Money staff read receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts'
         and public.has_staff_role(array['owner','manager','reception','finance']::public.staff_role[]));
-- No insert / update / delete policy for the receipts bucket: only the Edge Function (service role) writes.

-- 2. receipt_documents ----------------------------------------------------------------------------------------------
create table if not exists public.receipt_documents (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('receipt', 'refund_receipt')),
  payment_id   uuid references public.payments (id),
  refund_id    uuid references public.refunds (id),
  receipt_no   text not null,
  storage_path text not null check (storage_path ~ '^[A-Za-z0-9/_.-]+\.pdf$'),
  method_label text,
  created_at   timestamptz not null default now(),
  check ((kind = 'receipt' and payment_id is not null and refund_id is null)
      or (kind = 'refund_receipt' and refund_id is not null))
);
create unique index if not exists receipt_documents_payment_key on public.receipt_documents (payment_id) where kind = 'receipt';
create unique index if not exists receipt_documents_refund_key on public.receipt_documents (refund_id) where kind = 'refund_receipt';

drop trigger if exists audit_row on public.receipt_documents;
create trigger audit_row after insert or update or delete on public.receipt_documents
  for each row execute function public.audit_row();

alter table public.receipt_documents enable row level security;
revoke all on public.receipt_documents from anon, authenticated;
grant select on public.receipt_documents to authenticated;
grant all on public.receipt_documents to service_role;
drop policy if exists "Money staff read receipt documents" on public.receipt_documents;
create policy "Money staff read receipt documents" on public.receipt_documents
  for select to authenticated
  using (public.has_staff_role(array['owner','manager','reception','finance']::public.staff_role[]));

-- 3. guest_messages -------------------------------------------------------------------------------------------------
create table if not exists public.guest_messages (
  id                uuid primary key default gen_random_uuid(),
  kind              text not null
                      check (kind in ('receipt', 'refund_receipt', 'booking_confirmation', 'deposit_request', 'pre_arrival')),
  reservation_id    uuid references public.reservations (id),
  payment_id        uuid references public.payments (id),
  refund_id         uuid references public.refunds (id),
  guest_id          uuid references public.guests (id),
  document_id       uuid references public.receipt_documents (id),
  to_email          text,
  status            text not null default 'queued'
                      check (status in ('queued', 'sending', 'sent', 'failed', 'no_email', 'skipped')),
  attempts          integer not null default 0,
  last_error        text,
  provider_id       text,
  payload           jsonb not null default '{}'::jsonb,
  requested_by      uuid,          -- empty = sent by the system on its own
  requested_by_name text,
  claimed_at        timestamptz,
  sent_at           timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
-- The system sends each automatic message once (staff "Send again" rows are not limited by this).
create unique index if not exists guest_messages_auto_key
  on public.guest_messages (kind, (coalesce(refund_id, payment_id, reservation_id))) where requested_by is null;
create index if not exists guest_messages_work_idx on public.guest_messages (status, updated_at);
create index if not exists guest_messages_payment_idx on public.guest_messages (payment_id, created_at desc);
create index if not exists guest_messages_refund_idx on public.guest_messages (refund_id, created_at desc);
create index if not exists guest_messages_reservation_idx on public.guest_messages (reservation_id, created_at desc);

create or replace function public.guest_messages_touch() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists guest_messages_touch on public.guest_messages;
create trigger guest_messages_touch before update on public.guest_messages
  for each row execute function public.guest_messages_touch();

drop trigger if exists audit_row on public.guest_messages;
create trigger audit_row after insert or update or delete on public.guest_messages
  for each row execute function public.audit_row();

alter table public.guest_messages enable row level security;
revoke all on public.guest_messages from anon, authenticated;
grant select on public.guest_messages to authenticated;
grant all on public.guest_messages to service_role;
drop policy if exists "Money staff read guest messages" on public.guest_messages;
create policy "Money staff read guest messages" on public.guest_messages
  for select to authenticated
  using (public.has_staff_role(array['owner','manager','reception','finance']::public.staff_role[]));
-- No insert / update / delete policy: only the functions below write.

-- 4. Queue and poke (internal: no one is granted these) --------------------------------------------------------------
create or replace function public.guest_mail_enqueue(
  p_kind           text,
  p_reservation_id uuid,
  p_payment_id     uuid,
  p_refund_id      uuid,
  p_payload        jsonb default '{}'::jsonb,
  p_requested_by   uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_guest uuid;
  v_id    uuid;
begin
  select guest_id into v_guest from public.reservations where id = p_reservation_id;
  insert into public.guest_messages (kind, reservation_id, payment_id, refund_id, guest_id, payload, requested_by, requested_by_name)
  values (p_kind, p_reservation_id, p_payment_id, p_refund_id, v_guest, coalesce(p_payload, '{}'::jsonb), p_requested_by,
          (select full_name from public.staff where id = p_requested_by))
  on conflict do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Asks the send-receipt Edge Function to work through the queue. pg_net only sends after the transaction commits, so a
-- rolled-back payment never sends anything. No secret set yet: do nothing (staff can still send by hand).
create or replace function public.guest_mail_kick() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'guest_mail_hook_secret' limit 1;
  if v_secret is null or v_secret = '' then
    return;
  end if;
  perform net.http_post(
    url     := 'https://splpjwumqtfwsvdlgauo.supabase.co/functions/v1/send-receipt',
    body    := jsonb_build_object('action', 'process'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-mail-hook-secret', v_secret),
    timeout_milliseconds := 20000
  );
exception when others then
  raise warning 'guest_mail_kick: %', sqlerrm;
end $$;

-- 5. Triggers: never let email get in the way of money --------------------------------------------------------------
create or replace function public.guest_mail_on_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_res uuid;
begin
  if new.status is distinct from 'confirmed' then return new; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from 'confirmed' then return new; end if;
  begin
    select reservation_id into v_res from public.folios where id = new.folio_id;
    if public.guest_mail_enqueue('receipt', v_res, new.id, null) is not null then
      perform public.guest_mail_kick();
    end if;
  exception when others then
    raise warning 'guest_mail_on_payment: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists guest_mail_receipt on public.payments;
create trigger guest_mail_receipt after insert or update of status on public.payments
  for each row execute function public.guest_mail_on_payment();

create or replace function public.guest_mail_on_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from 'completed' then return new; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from 'completed' then return new; end if;
  begin
    if public.guest_mail_enqueue('refund_receipt', new.reservation_id, new.payment_id, new.id) is not null then
      perform public.guest_mail_kick();
    end if;
  exception when others then
    raise warning 'guest_mail_on_refund: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists guest_mail_refund_receipt on public.refunds;
create trigger guest_mail_refund_receipt after insert or update of status on public.refunds
  for each row execute function public.guest_mail_on_refund();

create or replace function public.guest_mail_on_reservation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if public.guest_mail_enqueue('booking_confirmation', new.id, null, null) is not null then
      perform public.guest_mail_kick();
    end if;
  exception when others then
    raise warning 'guest_mail_on_reservation: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists guest_mail_booking on public.reservations;
create trigger guest_mail_booking after insert on public.reservations
  for each row execute function public.guest_mail_on_reservation();

-- 6. Deposit link (paystack-init, service role) ---------------------------------------------------------------------
create or replace function public.guest_mail_queue_deposit_link(p_payment_id uuid, p_link text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_res  public.reservations;
  v_pay  public.payments;
  v_id   uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can queue a deposit link' using errcode = '42501';
  end if;
  if p_link is null or p_link !~ '^https://[A-Za-z0-9.-]*paystack\.(com|co)/' then
    raise exception 'That is not a Paystack payment link' using errcode = 'P0001';
  end if;
  select * into v_pay from public.payments where id = p_payment_id;
  if v_pay.id is null then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  select r.* into v_res from public.reservations r join public.folios f on f.reservation_id = r.id where f.id = v_pay.folio_id;
  v_id := public.guest_mail_enqueue('deposit_request', v_res.id, v_pay.id, null,
            jsonb_build_object('link', p_link, 'amount', v_pay.amount, 'due_by', v_res.deposit_due_by));
  if v_id is not null then
    perform public.guest_mail_kick();
  end if;
  return v_id;
end $$;

-- 7. Schedule helpers (called by pg_cron as postgres) ---------------------------------------------------------------
create or replace function public.queue_prearrival_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer := 0;
  r       record;
begin
  for r in
    select res.id
      from public.reservations res
      left join public.properties p on p.id = res.property_id
     where res.status = 'confirmed'
       and res.check_in = (now() at time zone coalesce(p.timezone, 'Africa/Accra'))::date + 1
  loop
    if public.guest_mail_enqueue('pre_arrival', r.id, null, null) is not null then
      v_count := v_count + 1;
    end if;
  end loop;
  if v_count > 0 then
    perform public.guest_mail_kick();
  end if;
  return v_count;
end $$;

-- What counts as "due another try": the same rule guest_mail_claim uses.
create or replace function public.guest_mail_claimable(m public.guest_messages) returns boolean
language sql stable set search_path = public as $$
  select m.created_at > now() - interval '7 days'
     and (m.status = 'queued'
          or (m.status = 'failed' and m.attempts < 4
              and m.updated_at < now() - make_interval(mins => 10 * greatest(m.attempts, 1)))
          or (m.status = 'sending' and m.claimed_at < now() - interval '10 minutes'))
$$;

create or replace function public.guest_mail_retry_due() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.guest_messages m where public.guest_mail_claimable(m)) then
    perform public.guest_mail_kick();
    return true;
  end if;
  return false;
end $$;

-- 8. Staff --------------------------------------------------------------------------------------------------------
-- "Email to guest" / "Send again". Queues one new message (the Edge Function sends it straight away) and returns its id.
-- The guest's email is whatever is on file when it is sent; reception changes it first through the guests table
-- (policy "Front office updates guests"), which the audit log records.
create or replace function public.guest_mail_request(
  p_kind           text,
  p_payment_id     uuid default null,
  p_refund_id      uuid default null,
  p_reservation_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_res  uuid := p_reservation_id;
  v_pay  public.payments;
  v_ref  public.refunds;
  r      public.reservations;
  v_target uuid;
begin
  if p_kind = 'refund_receipt' then
    select * into v_ref from public.refunds where id = p_refund_id;
    if v_ref.id is null then raise exception 'Refund not found' using errcode = 'P0002'; end if;
    if not (public.has_staff_role(array['owner','manager','finance']::public.staff_role[])
            or (v_ref.requested_by = auth.uid() and public.has_staff_role(array['reception']::public.staff_role[]))) then
      raise exception 'Only the owner, a manager or finance can send a refund receipt' using errcode = '42501';
    end if;
    if v_ref.status <> 'completed' then
      raise exception 'The refund is not finished yet, so there is no refund receipt' using errcode = 'P0001';
    end if;
    v_res := v_ref.reservation_id;
  else
    if not public.has_staff_role(array['owner','manager','reception','finance']::public.staff_role[]) then
      raise exception 'Only reception, finance, managers and owners can email guests' using errcode = '42501';
    end if;
    if p_kind = 'receipt' then
      select * into v_pay from public.payments where id = p_payment_id;
      if v_pay.id is null then raise exception 'Payment not found' using errcode = 'P0002'; end if;
      if v_pay.status <> 'confirmed' then
        raise exception 'This payment has not arrived yet, so there is no receipt' using errcode = 'P0001';
      end if;
      select reservation_id into v_res from public.folios where id = v_pay.folio_id;
    elsif p_kind in ('booking_confirmation', 'pre_arrival') then
      select * into r from public.reservations where id = p_reservation_id;
      if r.id is null then raise exception 'Booking not found' using errcode = 'P0002'; end if;
      if r.status in ('cancelled', 'no_show') then
        raise exception 'This booking is cancelled' using errcode = 'P0001';
      end if;
    else
      raise exception 'That kind of email cannot be sent by hand' using errcode = 'P0001';
    end if;
  end if;

  -- A double tap: the same email asked for by the same person in the last 30 seconds is not queued twice.
  v_target := case p_kind when 'refund_receipt' then v_ref.id when 'receipt' then v_pay.id else v_res end;
  if exists (select 1 from public.guest_messages m
              where m.kind = p_kind and m.requested_by = auth.uid()
                and coalesce(m.refund_id, m.payment_id, m.reservation_id) = v_target
                and m.created_at > now() - interval '30 seconds') then
    raise exception 'That email is already on its way. Wait a moment.' using errcode = 'P0001';
  end if;

  return public.guest_mail_enqueue(p_kind, v_res,
           case when p_kind in ('receipt', 'refund_receipt') then coalesce(v_pay.id, v_ref.payment_id) end,
           case when p_kind = 'refund_receipt' then v_ref.id end,
           '{}'::jsonb, auth.uid());
end $$;

-- "Download": may this person open this receipt? Returns the stored PDF path if there is one yet.
create or replace function public.receipt_open(p_payment_id uuid default null, p_refund_id uuid default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_pay public.payments;
  v_ref public.refunds;
  v_doc public.receipt_documents;
begin
  if p_refund_id is not null then
    select * into v_ref from public.refunds where id = p_refund_id;
    if v_ref.id is null then raise exception 'Refund not found' using errcode = 'P0002'; end if;
    if not (public.has_staff_role(array['owner','manager','finance']::public.staff_role[])
            or (v_ref.requested_by = auth.uid() and public.has_staff_role(array['reception']::public.staff_role[]))) then
      raise exception 'Only the owner, a manager or finance can open a refund receipt' using errcode = '42501';
    end if;
    if v_ref.status <> 'completed' then
      raise exception 'The refund is not finished yet, so there is no refund receipt' using errcode = 'P0001';
    end if;
    select * into v_doc from public.receipt_documents where refund_id = v_ref.id and kind = 'refund_receipt';
  else
    if not public.has_staff_role(array['owner','manager','reception','finance']::public.staff_role[]) then
      raise exception 'Only reception, finance, managers and owners can open receipts' using errcode = '42501';
    end if;
    select * into v_pay from public.payments where id = p_payment_id;
    if v_pay.id is null then raise exception 'Payment not found' using errcode = 'P0002'; end if;
    if v_pay.status <> 'confirmed' then
      raise exception 'This payment has not arrived yet, so there is no receipt' using errcode = 'P0001';
    end if;
    select * into v_doc from public.receipt_documents where payment_id = v_pay.id and kind = 'receipt';
  end if;
  return json_build_object('ok', true, 'document_id', v_doc.id, 'storage_path', v_doc.storage_path);
end $$;

-- 9. Edge Function only (service role) ------------------------------------------------------------------------------
-- Claims up to p_limit messages (or the one asked for) so two runs never send the same email twice.
create or replace function public.guest_mail_claim(p_message_id uuid default null, p_limit integer default 10)
returns uuid[]
language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[];
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the mail service can claim messages' using errcode = '42501';
  end if;
  with picked as (
    select m.id from public.guest_messages m
     where (p_message_id is null or m.id = p_message_id)
       and public.guest_mail_claimable(m)
     order by m.created_at
     limit greatest(1, least(coalesce(p_limit, 10), 25))
     for update skip locked
  ), claimed as (
    update public.guest_messages g
       set status = 'sending', attempts = g.attempts + 1, claimed_at = now()
      from picked where g.id = picked.id
    returning g.id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_ids from claimed;
  return v_ids;
end $$;

-- Everything the email and the PDF need, in one read. Totals are as they stand now.
create or replace function public.guest_mail_context(p_message_id uuid default null, p_payment_id uuid default null,
                                                     p_refund_id uuid default null)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  m      public.guest_messages;
  v_pay  uuid := p_payment_id;
  v_ref  uuid := p_refund_id;
  v_res  uuid;
  x      public.refunds;
  p      public.payments;
  r      public.reservations;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the mail service can read this' using errcode = '42501';
  end if;
  if p_message_id is not null then
    select * into m from public.guest_messages where id = p_message_id;
    if m.id is null then raise exception 'Message not found' using errcode = 'P0002'; end if;
    v_pay := m.payment_id; v_ref := m.refund_id; v_res := m.reservation_id;
  end if;
  if v_ref is not null then
    select * into x from public.refunds where id = v_ref;
    v_pay := coalesce(v_pay, x.payment_id);
    v_res := coalesce(v_res, x.reservation_id);
  end if;
  if v_pay is not null then
    select * into p from public.payments where id = v_pay;
    if v_res is null then select reservation_id into v_res from public.folios where id = p.folio_id; end if;
  end if;
  select * into r from public.reservations where id = v_res;

  return json_build_object(
    'message', case when m.id is null then null else json_build_object(
      'id', m.id, 'kind', m.kind, 'status', m.status, 'attempts', m.attempts, 'payload', m.payload,
      'requested_by', m.requested_by, 'created_at', m.created_at) end,
    'guest', (select json_build_object('id', g.id, 'name', g.full_name, 'email', g.email, 'phone', g.phone)
                from public.guests g where g.id = r.guest_id),
    'reservation', case when r.id is null then null else json_build_object(
      'id', r.id, 'check_in', r.check_in, 'check_out', r.check_out, 'status', r.status,
      'deposit_due', r.deposit_due, 'deposit_due_by', r.deposit_due_by, 'deposit_status', r.deposit_status) end,
    'unit', (select json_build_object('name', u.name, 'type', u.type) from public.units u where u.id = r.unit_id),
    'timezone', coalesce((select pr.timezone from public.properties pr where pr.id = r.property_id), 'Africa/Accra'),
    'payment', case when p.id is null then null else json_build_object(
      'id', p.id, 'amount', p.amount, 'method', p.method, 'channel', p.channel, 'status', p.status,
      'reference', p.reference, 'paystack_id', p.paystack_id, 'receipt_no', p.receipt_no, 'via_paystack', p.via_paystack,
      'created_at', p.created_at, 'confirmed_at', p.confirmed_at, 'payer_name', p.payer_name, 'paid_on', p.paid_on,
      'recorded_by_name', (select s.full_name from public.staff s where s.id = p.recorded_by),
      'confirmed_by_name', (select s.full_name from public.staff s where s.id = p.confirmed_by)) end,
    'refund', case when x.id is null then null else json_build_object(
      'id', x.id, 'amount', x.amount, 'kind', x.kind, 'route', x.route, 'status', x.status, 'reason', x.reason,
      'completed_at', x.completed_at, 'paystack_refund_id', x.paystack_refund_id, 'bank_reference', x.bank_reference,
      'approved_by_name', (select s.full_name from public.staff s where s.id = x.approved_by),
      'paid_by_name', (select s.full_name from public.staff s where s.id = x.paid_by)) end,
    'totals', case when r.id is null then null else json_build_object(
      'charged',  coalesce((select sum(c.amount) from public.charges c join public.folios f on f.id = c.folio_id
                             where f.reservation_id = r.id), 0),
      'paid',     coalesce((select sum(q.amount) from public.payments q join public.folios f on f.id = q.folio_id
                             where f.reservation_id = r.id and q.status = 'confirmed'), 0),
      'refunded', coalesce((select sum(z.amount) from public.refunds z where z.reservation_id = r.id
                             and z.status = 'completed'), 0),
      'balance',  coalesce((select sum(f.balance) from public.folios f where f.reservation_id = r.id), 0)) end,
    'document', (select json_build_object('id', d.id, 'storage_path', d.storage_path, 'method_label', d.method_label,
                                          'receipt_no', d.receipt_no)
                   from public.receipt_documents d
                  where (x.id is not null and d.refund_id = x.id and d.kind = 'refund_receipt')
                     or (x.id is null and p.id is not null and d.payment_id = p.id and d.kind = 'receipt')
                  limit 1)
  );
end $$;

create or replace function public.receipt_document_save(
  p_kind         text,
  p_payment_id   uuid,
  p_refund_id    uuid,
  p_receipt_no   text,
  p_storage_path text,
  p_method_label text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the mail service can save a receipt' using errcode = '42501';
  end if;
  select id into v_id from public.receipt_documents
   where (p_kind = 'receipt' and kind = 'receipt' and payment_id = p_payment_id)
      or (p_kind = 'refund_receipt' and kind = 'refund_receipt' and refund_id = p_refund_id);
  if v_id is not null then
    return v_id;      -- a receipt is made once and never changed
  end if;
  insert into public.receipt_documents (kind, payment_id, refund_id, receipt_no, storage_path, method_label)
  values (p_kind, p_payment_id, case when p_kind = 'refund_receipt' then p_refund_id end, p_receipt_no, p_storage_path,
          left(nullif(btrim(coalesce(p_method_label, '')), ''), 80))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.guest_mail_finish(
  p_message_id  uuid,
  p_status      text,
  p_to_email    text default null,
  p_provider_id text default null,
  p_error       text default null,
  p_document_id uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the mail service can record a result' using errcode = '42501';
  end if;
  if p_status not in ('sent', 'failed', 'no_email', 'skipped') then
    raise exception 'Unknown result' using errcode = 'P0001';
  end if;
  update public.guest_messages
     set status      = p_status,
         to_email    = coalesce(left(nullif(btrim(coalesce(p_to_email, '')), ''), 254), to_email),
         provider_id = coalesce(left(p_provider_id, 120), provider_id),
         last_error  = case when p_status in ('failed', 'no_email', 'skipped') then left(p_error, 300) else null end,
         document_id = coalesce(p_document_id, document_id),
         sent_at     = case when p_status = 'sent' then now() else sent_at end
   where id = p_message_id;
end $$;

-- 10. Who can call what ---------------------------------------------------------------------------------------------
revoke execute on function public.guest_mail_enqueue(text, uuid, uuid, uuid, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.guest_mail_kick() from public, anon, authenticated;
revoke execute on function public.guest_mail_on_payment() from public, anon, authenticated;
revoke execute on function public.guest_mail_on_refund() from public, anon, authenticated;
revoke execute on function public.guest_mail_on_reservation() from public, anon, authenticated;
revoke execute on function public.queue_prearrival_reminders() from public, anon, authenticated;
revoke execute on function public.guest_mail_retry_due() from public, anon, authenticated;
revoke execute on function public.guest_mail_claimable(public.guest_messages) from public, anon, authenticated;

revoke execute on function public.guest_mail_request(text, uuid, uuid, uuid) from public, anon;
grant  execute on function public.guest_mail_request(text, uuid, uuid, uuid) to authenticated;
revoke execute on function public.receipt_open(uuid, uuid) from public, anon;
grant  execute on function public.receipt_open(uuid, uuid) to authenticated;

revoke execute on function public.guest_mail_queue_deposit_link(uuid, text) from public, anon, authenticated;
grant  execute on function public.guest_mail_queue_deposit_link(uuid, text) to service_role;
revoke execute on function public.guest_mail_claim(uuid, integer) from public, anon, authenticated;
grant  execute on function public.guest_mail_claim(uuid, integer) to service_role;
revoke execute on function public.guest_mail_context(uuid, uuid, uuid) from public, anon, authenticated;
grant  execute on function public.guest_mail_context(uuid, uuid, uuid) to service_role;
revoke execute on function public.receipt_document_save(text, uuid, uuid, text, text, text) from public, anon, authenticated;
grant  execute on function public.receipt_document_save(text, uuid, uuid, text, text, text) to service_role;
revoke execute on function public.guest_mail_finish(uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant  execute on function public.guest_mail_finish(uuid, text, text, text, text, uuid) to service_role;
grant  execute on function public.guest_mail_claimable(public.guest_messages) to service_role;


-- ================================================================================================================
-- DRY-RUN CHECKS. Everything below runs inside the same transaction and is rolled back at the end.
-- Nothing is emailed: guest_mail_kick is replaced here by a stand-in that only counts the pokes.
-- ================================================================================================================
create temp table dry_results (n serial, check_name text, pass boolean, detail text);
grant all on dry_results to public;
grant all on sequence dry_results_n_seq to public;
create temp table dry_kicks (at timestamptz default clock_timestamp());
grant all on dry_kicks to public;

create or replace function public.guest_mail_kick() returns void
language plpgsql security definer set search_path = public as $$
begin insert into dry_kicks default values; end $$;

create or replace function pg_temp.ok(p_name text, p_pass boolean, p_detail text default null) returns void
language sql as $$ insert into dry_results (check_name, pass, detail) values (p_name, coalesce(p_pass, false), p_detail) $$;

create or replace function pg_temp.as_user(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select set_config('request.jwt.claim.sub', p_uid::text, true);
  select set_config('request.jwt.claim.role', 'authenticated', true);
$$;
create or replace function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  select set_config('request.jwt.claim.sub', '', true);
  select set_config('request.jwt.claim.role', 'service_role', true);
$$;

-- Pretend people and a pretend booking ------------------------------------------------------------------------------
do $$
declare
  v_prop uuid := (select id from public.properties limit 1);
begin
  insert into auth.users (id, instance_id, aud, role, email)
  values ('d0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dry-recep@example.invalid'),
         ('d0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dry-fin@example.invalid'),
         ('d0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dry-hk@example.invalid');
  insert into public.staff (id, property_id, full_name, role, roles, active)
  values ('d0000000-0000-4000-8000-000000000001', v_prop, 'Dry Reception', 'reception', array['reception']::public.staff_role[], true),
         ('d0000000-0000-4000-8000-000000000002', v_prop, 'Dry Finance', 'finance', array['finance']::public.staff_role[], true),
         ('d0000000-0000-4000-8000-000000000003', v_prop, 'Dry Housekeeping', 'housekeeping', array['housekeeping']::public.staff_role[], true);
  insert into public.units (id, property_id, name, type, status, rate)
  values ('d0000000-0000-4000-8000-0000000000a1', v_prop, 'Dry Room 99', 'Standard Room', 'available', 400);
  insert into public.guests (id, full_name, email, phone)
  values ('d0000000-0000-4000-8000-0000000000b1', 'Ama Dry', 'ama.dry@example.invalid', '0241234567');
end $$;

-- 1. A booking queues a booking confirmation, and pokes the mail function
insert into public.reservations (id, property_id, guest_id, unit_id, check_in, check_out, status, balance, deposit_status)
values ('d0000000-0000-4000-8000-0000000000c1', (select id from public.properties limit 1),
        'd0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-0000000000a1',
        (now() at time zone 'Africa/Accra')::date + 1, (now() at time zone 'Africa/Accra')::date + 3, 'confirmed', 0, 'not_needed');
insert into public.folios (id, reservation_id, balance, status) values ('d0000000-0000-4000-8000-0000000000f1', 'd0000000-0000-4000-8000-0000000000c1', 800, 'open');
insert into public.charges (folio_id, description, amount) values ('d0000000-0000-4000-8000-0000000000f1', 'Dry night', 800);

select pg_temp.ok('1. booking confirmation queued',
  exists (select 1 from public.guest_messages where kind = 'booking_confirmation'
           and reservation_id = 'd0000000-0000-4000-8000-0000000000c1' and status = 'queued'
           and guest_id = 'd0000000-0000-4000-8000-0000000000b1'));
select pg_temp.ok('1b. the mail function was poked', (select count(*) from dry_kicks) >= 1);

-- 2. Paystack confirms a MoMo payment: receipt queued, payment confirmed
insert into public.payments (id, folio_id, amount, method, status, reference, recorded_by, via_paystack)
values ('d0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000f1', 300, 'momo', 'pending',
        'MCI-PS-DRYRUN000001', 'd0000000-0000-4000-8000-000000000001', true);
select pg_temp.ok('2a. no receipt for a payment still waiting',
  not exists (select 1 from public.guest_messages where payment_id = 'd0000000-0000-4000-8000-0000000000e1'));
select pg_temp.as_service();
set local role service_role;
select public.paystack_mark_paid('MCI-PS-DRYRUN000001', 30000, 'GHS', '999', 'mobile_money');
reset role;
select pg_temp.ok('2b. payment confirmed', (select status from public.payments where id = 'd0000000-0000-4000-8000-0000000000e1') = 'confirmed');
select pg_temp.ok('2c. receipt queued once',
  (select count(*) from public.guest_messages where kind = 'receipt' and payment_id = 'd0000000-0000-4000-8000-0000000000e1') = 1);

-- 3. A broken mail queue can never stop a payment: sabotage the queue, confirm a bank transfer as a second person
create or replace function public.guest_mail_enqueue(p_kind text, p_reservation_id uuid, p_payment_id uuid, p_refund_id uuid,
  p_payload jsonb default '{}'::jsonb, p_requested_by uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$ begin raise exception 'dry-run sabotage'; end $$;
insert into public.payments (id, folio_id, amount, method, status, reference, recorded_by, paid_on, payer_name)
values ('d0000000-0000-4000-8000-0000000000e2', 'd0000000-0000-4000-8000-0000000000f1', 100, 'bank_transfer', 'pending',
        'DRY-BANK-REF-1', 'd0000000-0000-4000-8000-000000000001', current_date, 'Dry Ltd');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000002');
set local role authenticated;
select public.confirm_payment('d0000000-0000-4000-8000-0000000000e2');
reset role;
select pg_temp.ok('3a. bank transfer confirmed even though the mail queue failed',
  (select status from public.payments where id = 'd0000000-0000-4000-8000-0000000000e2') = 'confirmed');
select pg_temp.ok('3b. and the bill still went down', (select balance from public.folios where id = 'd0000000-0000-4000-8000-0000000000f1') = 400);
select pg_temp.ok('3c. no message from the sabotaged queue',
  not exists (select 1 from public.guest_messages where payment_id = 'd0000000-0000-4000-8000-0000000000e2'));
-- put the real queue back (same body as the script)
create or replace function public.guest_mail_enqueue(
  p_kind text, p_reservation_id uuid, p_payment_id uuid, p_refund_id uuid,
  p_payload jsonb default '{}'::jsonb, p_requested_by uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_guest uuid; v_id uuid;
begin
  select guest_id into v_guest from public.reservations where id = p_reservation_id;
  insert into public.guest_messages (kind, reservation_id, payment_id, refund_id, guest_id, payload, requested_by, requested_by_name)
  values (p_kind, p_reservation_id, p_payment_id, p_refund_id, v_guest, coalesce(p_payload, '{}'::jsonb), p_requested_by,
          (select full_name from public.staff where id = p_requested_by))
  on conflict do nothing returning id into v_id;
  return v_id;
end $$;

-- 4. Staff: who may ask for a receipt to be emailed, and the double tap
do $$
declare v uuid; v_err text; v_open json; v_seen bigint;
begin
  perform pg_temp.as_user('d0000000-0000-4000-8000-000000000001');
  set local role authenticated;
  v := public.guest_mail_request('receipt', 'd0000000-0000-4000-8000-0000000000e1', null, null);
  reset role;
  perform pg_temp.ok('4a. reception can ask to email a receipt', v is not null);
  perform pg_temp.ok('4b. it is a new row with who asked',
    (select requested_by_name from public.guest_messages where id = v) = 'Dry Reception');

  begin
    perform pg_temp.as_user('d0000000-0000-4000-8000-000000000001');
    set local role authenticated;
    perform public.guest_mail_request('receipt', 'd0000000-0000-4000-8000-0000000000e1', null, null);
    v_err := 'no error';
  exception when others then v_err := sqlerrm;
  end;
  reset role;
  perform pg_temp.ok('4c. a double tap is refused', v_err like 'That email is already on its way%', v_err);

  begin
    perform pg_temp.as_user('d0000000-0000-4000-8000-000000000003');
    set local role authenticated;
    perform public.guest_mail_request('receipt', 'd0000000-0000-4000-8000-0000000000e1', null, null);
    v_err := 'no error';
  exception when others then v_err := sqlstate;
  end;
  reset role;
  perform pg_temp.ok('4d. housekeeping cannot email guests', v_err = '42501', v_err);

  begin
    perform pg_temp.as_user('d0000000-0000-4000-8000-000000000003');
    set local role authenticated;
    perform public.receipt_open('d0000000-0000-4000-8000-0000000000e1', null);
    v_err := 'no error';
  exception when others then v_err := sqlstate;
  end;
  reset role;
  perform pg_temp.ok('4e. housekeeping cannot open receipts', v_err = '42501', v_err);

  perform pg_temp.as_user('d0000000-0000-4000-8000-000000000001');
  set local role authenticated;
  v_open := public.receipt_open('d0000000-0000-4000-8000-0000000000e1', null);
  v_seen := (select count(*) from public.guest_messages);
  reset role;
  perform pg_temp.ok('4f. reception can open a receipt', (v_open ->> 'ok')::boolean);
  perform pg_temp.ok('4g. reception sees guest messages', v_seen >= 2, v_seen::text);

  begin
    perform pg_temp.as_user('d0000000-0000-4000-8000-000000000001');
    set local role authenticated;
    insert into public.guest_messages (kind, status) values ('receipt', 'sent');
    v_err := 'no error';
  exception when others then v_err := sqlstate;
  end;
  reset role;
  perform pg_temp.ok('4h. nobody writes guest_messages directly', v_err = '42501', v_err);

  begin
    perform pg_temp.as_user('d0000000-0000-4000-8000-000000000001');
    set local role authenticated;
    perform public.guest_mail_claim(null, 10);
    v_err := 'no error';
  exception when others then v_err := sqlstate;
  end;
  reset role;
  perform pg_temp.ok('4i. staff cannot claim messages', v_err = '42501', v_err);
end $$;

-- 5. The Edge Function's side: claim, read, finish
do $$
declare v_ids uuid[]; v_again uuid[]; v_ctx json; v_msg uuid; v_doc uuid;
begin
  perform pg_temp.as_service();
  set local role service_role;
  v_ids := public.guest_mail_claim(null, 10);
  v_again := public.guest_mail_claim(null, 10);
  v_msg := (select id from public.guest_messages where kind = 'receipt' and payment_id = 'd0000000-0000-4000-8000-0000000000e1' and requested_by is null);
  v_ctx := public.guest_mail_context(v_msg, null, null);
  v_doc := public.receipt_document_save('receipt', 'd0000000-0000-4000-8000-0000000000e1', null, 'MCI-000999',
                                        '2026/MCI-000999.pdf', 'MTN MoMo ending 4567');
  perform public.guest_mail_finish(v_msg, 'sent', 'ama.dry@example.invalid', 're_123', null, v_doc);
  reset role;

  perform pg_temp.ok('5a. claim takes the queued messages', cardinality(v_ids) >= 3, cardinality(v_ids)::text);
  perform pg_temp.ok('5b. a second claim takes nothing more', cardinality(v_again) = 0, cardinality(v_again)::text);
  perform pg_temp.ok('5c. context has the guest email', v_ctx -> 'guest' ->> 'email' = 'ama.dry@example.invalid');
  perform pg_temp.ok('5d. context totals: charged 800', (v_ctx -> 'totals' ->> 'charged')::numeric = 800);
  perform pg_temp.ok('5e. context totals: paid 400', (v_ctx -> 'totals' ->> 'paid')::numeric = 400);
  perform pg_temp.ok('5f. context totals: still to pay 400', (v_ctx -> 'totals' ->> 'balance')::numeric = 400);
  perform pg_temp.ok('5g. context names the room', v_ctx -> 'unit' ->> 'name' = 'Dry Room 99');
  perform pg_temp.ok('5h. context names who took it', v_ctx -> 'payment' ->> 'recorded_by_name' = 'Dry Reception');
  perform pg_temp.ok('5i. message recorded as sent',
    (select status = 'sent' and sent_at is not null and to_email = 'ama.dry@example.invalid' and document_id = v_doc
       from public.guest_messages where id = v_msg));

  perform pg_temp.as_service();
  set local role service_role;
  perform pg_temp.ok('5j. saving the same receipt again keeps the first',
    public.receipt_document_save('receipt', 'd0000000-0000-4000-8000-0000000000e1', null, 'X', 'x/y.pdf', null) = v_doc);
  reset role;

  -- a failure is kept and becomes due again later (the touch trigger is paused so the clock can be wound back)
  alter table public.guest_messages disable trigger guest_messages_touch;
  update public.guest_messages set status = 'failed', attempts = 1, updated_at = now() - interval '11 minutes'
   where kind = 'booking_confirmation' and reservation_id = 'd0000000-0000-4000-8000-0000000000c1';
  perform pg_temp.ok('5k. a failed email is due another try after 10 minutes',
    (select public.guest_mail_claimable(m) from public.guest_messages m
      where kind = 'booking_confirmation' and reservation_id = 'd0000000-0000-4000-8000-0000000000c1'));
  update public.guest_messages set attempts = 4
   where kind = 'booking_confirmation' and reservation_id = 'd0000000-0000-4000-8000-0000000000c1';
  perform pg_temp.ok('5l. after 4 tries it stops trying by itself',
    not (select public.guest_mail_claimable(m) from public.guest_messages m
          where kind = 'booking_confirmation' and reservation_id = 'd0000000-0000-4000-8000-0000000000c1'));
  alter table public.guest_messages enable trigger guest_messages_touch;
end $$;

-- 6. Pre-arrival: the booking arrives tomorrow
select pg_temp.ok('6a. pre-arrival reminder queued for tomorrow''s arrival', public.queue_prearrival_reminders() >= 1);
select pg_temp.ok('6b. and only once', public.queue_prearrival_reminders() = 0);

-- 7. A finished refund gets a refund receipt
insert into public.refunds (id, payment_id, reservation_id, amount, kind, reason, route, status, requested_by)
values ('d0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000c1',
        50, 'goodwill', 'Dry run refund', 'paystack', 'approved', 'd0000000-0000-4000-8000-000000000001');
select pg_temp.ok('7a. no refund receipt before it is done',
  not exists (select 1 from public.guest_messages where refund_id = 'd0000000-0000-4000-8000-0000000000d1'));
update public.refunds set status = 'completed', completed_at = now() where id = 'd0000000-0000-4000-8000-0000000000d1';
select pg_temp.ok('7b. refund receipt queued when it completes',
  exists (select 1 from public.guest_messages where kind = 'refund_receipt' and refund_id = 'd0000000-0000-4000-8000-0000000000d1'));

-- 8. Deposit link: only a Paystack link, only the service role
do $$
declare v_err text; v uuid;
begin
  perform pg_temp.as_service();
  set local role service_role;
  begin
    perform public.guest_mail_queue_deposit_link('d0000000-0000-4000-8000-0000000000e2', 'https://evil.example.com/pay');
    v_err := 'no error';
  exception when others then v_err := sqlerrm;
  end;
  v := public.guest_mail_queue_deposit_link('d0000000-0000-4000-8000-0000000000e2', 'https://checkout.paystack.com/dryrun123');
  reset role;
  perform pg_temp.ok('8a. a link that is not Paystack is refused', v_err like 'That is not a Paystack%', v_err);
  perform pg_temp.ok('8b. a Paystack link is queued with the link',
    (select payload ->> 'link' from public.guest_messages where id = v) = 'https://checkout.paystack.com/dryrun123');

  begin
    perform pg_temp.as_user('d0000000-0000-4000-8000-000000000001');
    set local role authenticated;
    perform public.guest_mail_queue_deposit_link('d0000000-0000-4000-8000-0000000000e2', 'https://checkout.paystack.com/x');
    v_err := 'no error';
  exception when others then v_err := sqlstate;
  end;
  reset role;
  perform pg_temp.ok('8c. staff cannot queue a deposit link directly', v_err = '42501', v_err);
end $$;

-- 9. The bucket is private
select pg_temp.ok('9. receipts bucket exists and is private',
  exists (select 1 from storage.buckets where id = 'receipts' and public = false));

select n, case when pass then 'PASS' else 'FAIL' end as result, check_name, detail from dry_results order by n;
select count(*) filter (where not pass) as failures, count(*) as checks from dry_results;

rollback;
