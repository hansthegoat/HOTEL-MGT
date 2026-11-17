-- APPLIED 2026-11-17 with the owner's approval: 1 charge reversed (reservation 2030f979, Room 201, 1500).
-- Fix found while applying: in a data-modifying CTE the final UPDATE reads folios as they were BEFORE the
-- CTE ran, so reservations.balance kept the old value. The reservation sync is now a separate statement.
-- ===================================================================================
-- DATA FIX - REVIEW FIRST. DO NOT RUN WITHOUT THE OWNER'S APPROVAL.
-- ===================================================================================
-- Problem: reservations created before phase2_bookings.sql carry an up-front "full stay" room charge
-- (description like '3 nights · Room 101'). Under the owner's NIGHTLY charging decision the night audit
-- posts each night, so a stay that keeps that up-front charge is charged twice once it is checked in.
--
-- Findings on production when this was written (read-only queries, 2026-11-17):
--   * 3 reservations, all 'confirmed', none checked in yet (so nobody has been double charged yet).
--   * 1 up-front charge exists: reservation 2030f979-8f79-44c2-9cb1-909f465acff1 (1500, folio balance 1500).
--   * 0 'Room charge - ...' night-audit charges exist.
--   * Reservation f96fe1c9-... shows a confirmed payment of 1500 but folio balance 0 and no charges
--     (looks like test data; expected balance under the rule is -1500). Not changed by this script.
--   * Reservation 3c6d1097-... has no folio at all (check-in creates one). Not changed by this script.
--
-- Approach: NEVER delete money rows. Post a clearly labelled REVERSING charge (negative amount) and lower
-- the folio and reservation balances by the same amount, once per up-front charge. Run step 1 first
-- and look at the rows. The transaction ends in ROLLBACK; change it to COMMIT only after review.

-- STEP 1 (read-only): what would be reversed
select r.id as reservation_id, r.status, f.id as folio_id, c.id as charge_id, c.description, c.amount,
       f.balance as folio_balance, r.balance as reservation_balance
from charges c
join folios f on f.id = c.folio_id
join reservations r on r.id = f.reservation_id
where c.description ~ '^[0-9]+ nights? · '
  and not exists (select 1 from charges x where x.folio_id = f.id and x.description = 'Reversal - up-front stay charge (nightly charging) - ' || c.id::text);

-- STEP 2: apply (inside a transaction that rolls back until you change it)
begin;

with up as (
  select c.id as charge_id, c.folio_id, c.amount, f.reservation_id
  from charges c
  join folios f on f.id = c.folio_id
  where c.description ~ '^[0-9]+ nights? · '
    and c.amount > 0
    and not exists (
      select 1 from charges x
      where x.folio_id = f.id
        and x.description = 'Reversal - up-front stay charge (nightly charging) - ' || c.id::text)
), rev as (
  insert into charges (folio_id, description, amount)
  select folio_id, 'Reversal - up-front stay charge (nightly charging) - ' || charge_id::text, -amount from up
  returning folio_id, amount
), bump as (
  update folios f set balance = coalesce(f.balance, 0) + s.total
  from (select folio_id, sum(amount) total from rev group by folio_id) s
  where f.id = s.folio_id
  returning f.reservation_id
)
select count(*) as folios_reversed from bump;

-- Separate statement so it sees the folio balances updated above
update reservations r
   set balance = (select coalesce(sum(balance), 0) from folios where reservation_id = r.id)
 where r.balance is distinct from (select coalesce(sum(balance), 0) from folios where reservation_id = r.id)
   and exists (select 1 from charges c join folios f on f.id = c.folio_id
               where f.reservation_id = r.id and c.description like 'Reversal - up-front stay charge%');

-- Check before committing: every folio should satisfy balance = charges - confirmed payments
select f.id, f.balance,
       coalesce((select sum(amount) from charges c where c.folio_id = f.id), 0)
       - coalesce((select sum(amount) from payments p where p.folio_id = f.id and p.status = 'confirmed'), 0) as expected
from folios f;

rollback;  -- change to: commit;   only after the owner has reviewed STEP 1 and the check above
