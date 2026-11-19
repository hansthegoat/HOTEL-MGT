-- ONE-TIME clean start before opening (owner approved 2026-11-19). Removes the test bookings, guests, payments,
-- charges, folios, booking events, guest emails, receipts and test night audits, and retires the two test rooms.
-- This is the single exception to "no deletes": it runs once, before real guests, and the audit_row triggers
-- record every removed row in audit_log. Backup of the removed rows: Downloads/HOTEL-MGT-backups/test-data-backup-2026-11-19.json
-- Kept: staff, settings (properties), extras price list, audit log, Paystack sync tables, schedules.
-- Guard: stops without changing anything if the data no longer matches the reviewed test set.
begin;

do $$
begin
  if (select count(*) from public.reservations) <> 4
     or (select count(*) from public.guests) <> 2
     or (select count(*) from public.payments) <> 7
     or (select count(*) from public.charges) <> 6
     or (select count(*) from public.folios) <> 3
     or (select count(*) from public.refunds) <> 0
     or (select count(*) from public.housekeeping_tasks) <> 0
     or (select count(*) from public.maintenance_issues) <> 0
     or exists (select 1 from public.reservations where created_at > '2026-11-19 00:00+00')
     or exists (select 1 from public.guests g where g.full_name not in ('Akosua Mensah', 'Iddo Adu-Gyamfi')) then
    raise exception 'Clean start stopped: the data has changed since it was reviewed. Nothing was removed.';
  end if;
end $$;

delete from public.guest_messages;
delete from public.receipt_documents;
delete from public.guest_register;
delete from public.guest_identity;
delete from public.reservation_events;
delete from public.payments;
delete from public.charges;
delete from public.folios;
delete from public.reservations;
delete from public.guests;
delete from public.night_audits;

-- The two test rooms leave the board but stay in history
update public.units set active = false where name in ('Room 201', 'ROOM 2');

commit;
