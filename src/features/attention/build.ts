import { differenceInCalendarDays, parseISO, subDays, format } from "date-fns";
import type { AttentionInputs, StayDates } from "@/lib/api/attention";
import { formatCedis } from "@/lib/utils";
import type { Role } from "@/lib/operations";
import { reconcile, type ProblemKind } from "@/features/reconciliation/match";
import { daysLatePhrase } from "./time-words";

/** A room blocked or out of order for this many days is no longer "just a repair". */
export const BLOCKED_LONG_DAYS = 3;
/** This many failed payments on one booking (in the history window) is worth a look. */
export const FAILED_REPEAT = 2;
/** A person confirming money outside these hours (Ghana time, which is UTC) is worth a look. */
export const NORMAL_HOURS = { from: 6, to: 22 } as const;

export type AttentionGroup = "money" | "bookings" | "rooms" | "audit" | "staff";
export type AttentionIcon =
  | "owing"
  | "cancelled"
  | "changed"
  | "late"
  | "fault"
  | "blocked"
  | "audit"
  | "staff"
  | "payout"
  | "failed"
  | "night";

export type AttentionLink =
  | { to: "/reservations/$id"; params: { id: string } }
  | { to: "/maintenance/$id"; params: { id: string } }
  | { to: "/units/$id"; params: { id: string } }
  | { to: "/night-audit" }
  | { to: "/staff" }
  | { to: "/finance/refunds" }
  | { to: "/finance/reconciliation" };

export interface AttentionItem {
  /** Stable: the same situation always has the same id, so "Seen" sticks. */
  id: string;
  group: AttentionGroup;
  icon: AttentionIcon;
  urgent: boolean;
  /** One plain sentence. */
  sentence: string;
  who: string | null;
  /** ISO time the thing happened (or the date it was due). */
  at: string;
  /** Shown instead of "how long ago" when lateness is the point: "1 day late". */
  when?: string;
  linkLabel: string;
  link: AttentionLink;
}

export const GROUP_WORD: Record<AttentionGroup, string> = {
  money: "Money",
  bookings: "Bookings",
  rooms: "Rooms",
  audit: "Night audit",
  staff: "Staff",
};

export const CHECKOUT_REASONS: Record<string, string> = {
  pay_later: "will pay later",
  transfer_pending: "transfer not cleared yet",
  disputed: "guest disputes a charge",
};

const first = (name: string | null | undefined) => (name ? (name.split(" ")[0] ?? name) : null);
const nightsWord = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;
const nights = (d: StayDates) => Math.max(differenceInCalendarDays(parseISO(d.checkOut), parseISO(d.checkIn)), 0);
const roleWord = (r: string) => (r === "finance" ? "Finance" : r.charAt(0).toUpperCase() + r.slice(1));
const dayWord = (iso: string) => format(parseISO(iso), "EEE d MMM");

/** Which roles see which groups: Owner and Manager everything; Finance only the money items. */
export function groupsFor(roles: readonly Role[]): AttentionGroup[] {
  if (roles.includes("Owner") || roles.includes("Manager")) return ["money", "bookings", "rooms", "audit", "staff"];
  if (roles.includes("Finance/Admin")) return ["money"];
  return [];
}

export function buildAttentionItems(input: AttentionInputs, now: Date = new Date()): AttentionItem[] {
  const out: AttentionItem[] = [];
  const unitById = new Map(input.units.map((u) => [u.id, u]));
  const today = input.today;

  // 1. Guests who left owing money
  for (const c of input.checkouts) {
    const why = c.reason === "other" ? (c.note ?? "other reason") : (CHECKOUT_REASONS[c.reason ?? ""] ?? null);
    const by = first(input.names[c.byId ?? ""]);
    out.push({
      id: `checkout:${c.id}`,
      group: "money",
      icon: "owing",
      urgent: true,
      sentence: `${c.guest} left owing ${formatCedis(c.owing)}${why ? `. Reason: ${why}` : ". No reason was recorded"}.`,
      who: by,
      at: c.at,
      linkLabel: "Open booking",
      link: { to: "/reservations/$id", params: { id: c.id } },
    });
  }

  // 2. Cancellations, no-shows and booking changes
  for (const e of input.bookingEvents) {
    const by = first(e.by);
    const link: AttentionLink = { to: "/reservations/$id", params: { id: e.reservationId } };
    if ((e.event === "cancelled" || e.event === "no_show") && e.onBill > 0) {
      const what = e.event === "cancelled" ? "cancelled" : "was marked a no-show";
      out.push({
        id: `event:${e.id}`,
        group: "money",
        icon: "cancelled",
        urgent: true,
        sentence: `${e.guest}'s booking ${what} with ${formatCedis(e.onBill)} still on the bill${e.reason ? `. Reason: ${e.reason}` : ""}.`,
        who: by,
        at: e.at,
        linkLabel: "Open booking",
        link,
      });
    }
    if (e.event === "changed" && e.old && e.next) {
      const rateOld = unitById.get(e.old.unitId)?.rate ?? 0;
      const rateNew = unitById.get(e.next.unitId)?.rate ?? 0;
      const totalOld = nights(e.old) * rateOld;
      const totalNew = nights(e.next) * rateNew;
      const fewer = nights(e.next) < nights(e.old);
      const cheaper = rateOld > 0 && rateNew > 0 && totalNew < totalOld;
      if (fewer || cheaper) {
        const dates = fewer ? `shortened from ${nightsWord(nights(e.old))} to ${nightsWord(nights(e.next))}` : "moved to a cheaper room";
        const less = cheaper ? ` (${formatCedis(totalOld - totalNew)} less)` : "";
        out.push({
          id: `event:${e.id}`,
          group: "bookings",
          icon: "changed",
          urgent: false,
          sentence: `${e.guest}'s stay was ${dates}${less}${e.reason ? `. Reason: ${e.reason}` : ""}.`,
          who: by,
          at: e.at,
          linkLabel: "Open booking",
          link,
        });
      }
    }
  }

  // 3. Arrivals that never came, guests past check-out
  for (const s of input.stays) {
    const link: AttentionLink = { to: "/reservations/$id", params: { id: s.id } };
    if (s.status === "confirmed") {
      out.push({
        id: `arrival:${s.id}:${s.checkIn}`,
        group: "bookings",
        icon: "late",
        urgent: false,
        sentence: `${s.guest} was due ${dayWord(s.checkIn)} for ${s.room} and has not checked in.`,
        who: null,
        at: parseISO(s.checkIn).toISOString(),
        when: daysLatePhrase(s.checkIn, today),
        linkLabel: "Open booking",
        link,
      });
    } else {
      out.push({
        id: `overstay:${s.id}:${s.checkOut}`,
        group: "bookings",
        icon: "late",
        urgent: true,
        sentence: `${s.guest} in ${s.room} was due to leave ${dayWord(s.checkOut)} and is still in.`,
        who: null,
        at: parseISO(s.checkOut).toISOString(),
        when: daysLatePhrase(s.checkOut, today),
        linkLabel: "Open booking",
        link,
      });
    }
  }

  // 4. Faults marked danger, rooms blocked a long time
  for (const f of input.faults) {
    out.push({
      id: `fault:${f.id}`,
      group: "rooms",
      icon: "fault",
      urgent: true,
      sentence: `${f.room}: ${f.category.toLowerCase()} fault marked as danger${f.description ? `: ${f.description}` : ""}.`,
      who: first(f.assignee),
      at: f.createdAt,
      linkLabel: "Open fault",
      link: { to: "/maintenance/$id", params: { id: f.id } },
    });
  }
  for (const u of input.units) {
    if ((u.status !== "maintenance" && u.status !== "out_of_service") || !u.blockedAt) continue;
    const days = differenceInCalendarDays(now, new Date(u.blockedAt));
    if (days < BLOCKED_LONG_DAYS) continue;
    out.push({
      id: `blocked:${u.id}:${u.blockedAt}`,
      group: "rooms",
      icon: "blocked",
      urgent: false,
      sentence: `${u.name} has been out of use for ${days} days${u.blockReason ? `: ${u.blockReason}` : ""}.`,
      who: null,
      at: u.blockedAt,
      linkLabel: "Open room",
      link: { to: "/units/$id", params: { id: u.id } },
    });
  }

  // 5. Night audit for yesterday
  const yesterday = format(subDays(parseISO(today), 1), "yyyy-MM-dd");
  const audit = input.nightAudits.find((a) => a.businessDate === yesterday);
  if (!input.skipped.includes("night_audit") && (!audit || (audit.status !== "closed"))) {
    const failed = audit?.status === "failed";
    out.push({
      id: `audit:${yesterday}:${audit?.status ?? "none"}`,
      group: "audit",
      icon: "audit",
      urgent: true,
      sentence: failed
        ? `Night audit for ${dayWord(yesterday)} failed and needs a second look.`
        : `Night audit for ${dayWord(yesterday)} has not been run.`,
      who: null,
      at: parseISO(today).toISOString(),
      linkLabel: "Open night audit",
      link: { to: "/night-audit" },
    });
  }

  // 5b. Refunds waiting for a second person
  const refundedBookings = new Set((input.refunds ?? []).filter((r) => r.kind === "deposit").map((r) => r.reservationId));
  for (const r of input.refunds ?? []) {
    if (r.status !== "requested") continue;
    out.push({
      id: `refund:${r.id}`,
      group: "money",
      icon: "owing",
      urgent: true,
      sentence: `Refund waiting for approval: ${formatCedis(r.amount)} back to ${r.guest}.`,
      who: first(r.by),
      at: r.at,
      linkLabel: "Open refunds",
      link: { to: "/finance/refunds" },
    });
  }

  // 5c. Refunds that could not be sent, and refunds declined this week
  for (const r of input.refunds ?? []) {
    if (r.status === "failed") {
      out.push({
        id: `refund-failed:${r.id}`,
        group: "money",
        icon: "failed",
        urgent: true,
        sentence: `A refund of ${formatCedis(r.amount)} to ${r.guest} could not be sent. Try again, or pay it back by bank.`,
        who: first(r.by),
        at: r.decidedAt ?? r.at,
        linkLabel: "Open refunds",
        link: { to: "/finance/refunds" },
      });
    } else if (r.status === "rejected" && (r.decidedAt ?? r.at) >= subDays(now, 7).toISOString()) {
      out.push({
        id: `refund-declined:${r.id}`,
        group: "money",
        icon: "cancelled",
        urgent: false,
        sentence: `A refund of ${formatCedis(r.amount)} to ${r.guest} was declined.`,
        who: first(r.by),
        at: r.decidedAt ?? r.at,
        linkLabel: "Open refunds",
        link: { to: "/finance/refunds" },
      });
    }
  }

  // 5d. Payments: repeated failures on one booking, and money confirmed by a person at night
  const failedBy = new Map<string, { guest: string; n: number; last: string }>();
  for (const p of input.payments ?? []) {
    if (p.status !== "failed" || !p.reservationId) continue;
    const c = failedBy.get(p.reservationId) ?? { guest: p.guest, n: 0, last: p.createdAt };
    c.n += 1;
    if (p.createdAt > c.last) c.last = p.createdAt;
    failedBy.set(p.reservationId, c);
  }
  for (const [reservationId, c] of failedBy) {
    if (c.n < FAILED_REPEAT) continue;
    out.push({
      id: `failed-repeat:${reservationId}:${c.n}`,
      group: "money",
      icon: "failed",
      urgent: false,
      sentence: `${c.n} payments failed on ${c.guest}'s booking. Check the guest has really paid.`,
      who: null,
      at: c.last,
      linkLabel: "Open booking",
      link: { to: "/reservations/$id", params: { id: reservationId } },
    });
  }
  for (const p of input.payments ?? []) {
    if (p.status !== "confirmed" || !p.confirmedById || !p.confirmedAt) continue;
    const hour = new Date(p.confirmedAt).getUTCHours();
    if (hour >= NORMAL_HOURS.from && hour < NORMAL_HOURS.to) continue;
    const by = first(input.names[p.confirmedById]);
    const what = p.method === "bank_transfer" ? "bank transfer" : "payment";
    out.push({
      id: `offhours:${p.id}`,
      group: "money",
      icon: "night",
      urgent: false,
      sentence: `${by ?? "Someone"} confirmed a ${formatCedis(p.amount)} ${what} for ${p.guest} at ${new Date(p.confirmedAt).toISOString().slice(11, 16)}, outside normal hours.`,
      who: by,
      at: p.confirmedAt,
      linkLabel: p.reservationId ? "Open booking" : "Open payouts",
      link: p.reservationId ? { to: "/reservations/$id", params: { id: p.reservationId } } : { to: "/finance/reconciliation" },
    });
  }

  // 5e. Room charges the night audit could not post
  for (const c of input.skippedCharges ?? []) {
    out.push({
      id: `charge-skipped:${c.businessDate}:${c.reservationId ?? c.message}`,
      group: "money",
      icon: "audit",
      urgent: true,
      sentence: `Night of ${dayWord(c.businessDate)}: ${c.message}.`,
      who: null,
      at: parseISO(c.businessDate).toISOString(),
      linkLabel: c.reservationId ? "Open booking" : "Open night audit",
      link: c.reservationId ? { to: "/reservations/$id", params: { id: c.reservationId } } : { to: "/night-audit" },
    });
  }

  // 5f. Paystack payouts that do not match the app
  if (input.reconciliation) {
    for (const p of reconcile(input.reconciliation, now).problems) {
      out.push({
        id: p.id,
        group: "money",
        icon: "payout",
        urgent: !CALM_PROBLEMS.includes(p.kind),
        sentence: p.sentence,
        who: null,
        at: p.at,
        linkLabel: "Open payouts",
        link: { to: "/finance/reconciliation" },
      });
    }
  }

  // 6. Deposits: money owed back, and holds that were released
  for (const d of input.deposits ?? []) {
    const link: AttentionLink = { to: "/reservations/$id", params: { id: d.id } };
    // A deposit with its own refund is covered by the "Refund waiting for approval" item above.
    if (d.kind === "refund" && refundedBookings.has(d.id)) continue;
    if (d.kind === "refund") {
      out.push({
        id: `deposit-refund:${d.id}`,
        group: "money",
        icon: "owing",
        urgent: true,
        sentence: `${d.guest}'s deposit${d.amount ? ` of ${formatCedis(d.amount)}` : ""} is to be refunded. A second person must approve the refund.`,
        who: null,
        at: d.at,
        linkLabel: "Open booking",
        link,
      });
    } else {
      out.push({
        id: `hold-released:${d.id}`,
        group: "bookings",
        icon: "cancelled",
        urgent: false,
        sentence: `${d.guest}'s hold on ${d.room} (arriving ${dayWord(d.checkIn)}) was released: no deposit within 24 hours.`,
        who: null,
        at: d.at,
        linkLabel: "Open booking",
        link,
      });
    }
  }

  // 6b. Extras: a changed price, a line not on the price list, one added after check-out, or a void
  for (const x of input.extras ?? []) {
    const link: AttentionLink = { to: "/reservations/$id", params: { id: x.reservationId } };
    const why = x.reason ? `. Reason: ${x.reason}` : "";
    if (x.priceOverride || x.afterCheckout) {
      const what = x.afterCheckout
        ? "after check-out"
        : x.listPrice != null
          ? `at ${formatCedis(x.unitPrice ?? 0)} each instead of the list price ${formatCedis(x.listPrice)}`
          : "not on the price list";
      out.push({
        id: `extra:${x.id}`,
        group: "money",
        icon: "changed",
        urgent: x.afterCheckout,
        sentence: `${x.guest} (${x.room}) was charged ${formatCedis(x.amount)} for ${x.description}, ${what}${why}.`,
        who: first(x.by),
        at: x.at,
        linkLabel: "Open booking",
        link,
      });
    }
    if (x.voidedAt) {
      out.push({
        id: `extra-void:${x.id}`,
        group: "money",
        icon: "cancelled",
        urgent: false,
        sentence: `${formatCedis(x.amount)} for ${x.description} was taken off ${x.guest}'s bill (voided)${x.voidReason ? `. Reason: ${x.voidReason}` : ""}.`,
        who: first(x.voidedBy),
        at: x.voidedAt,
        linkLabel: "Open booking",
        link,
      });
    }
  }

  // 6c. Guests checked in without an ID (manager override)
  for (const o of input.idOverrides ?? []) {
    out.push({
      id: `no-id:${o.reservationId}`,
      group: "bookings",
      icon: "staff",
      urgent: true,
      sentence: `${o.guest} was checked in to ${o.room} without an ID${o.reason ? `. Reason: ${o.reason}` : ""}.`,
      who: first(o.by),
      at: o.at,
      linkLabel: "Open booking",
      link: { to: "/reservations/$id", params: { id: o.reservationId } },
    });
  }

  // 7. Staff access changes
  for (const c of input.staffChanges) {
    const added = c.added.map(roleWord).join(", ");
    const removed = c.removed.map(roleWord).join(", ");
    const sentence =
      c.kind === "added"
        ? `${c.person} was added to the team${added ? ` as ${added}` : ""}.`
        : c.kind === "removed"
          ? `${c.person} was removed from the team.`
          : c.kind === "back"
            ? `${c.person} was given access again.`
            : `${c.person}: ${[added && `given the ${added} role`, removed && `the ${removed} role was removed`].filter(Boolean).join(", ")}.`;
    out.push({
      id: `staff:${c.id}`,
      group: "staff",
      icon: "staff",
      urgent: c.kind === "removed" || c.added.includes("owner") || c.added.includes("finance"),
      sentence,
      who: first(c.by),
      at: c.at,
      linkLabel: "Open team",
      link: { to: "/staff" },
    });
  }

  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.at.localeCompare(a.at));
}

/** Payout problems that are worth a look but are not a sign of missing money. */
const CALM_PROBLEMS: readonly ProblemKind[] = ["other_system", "payout_deductions", "payout_incomplete"];

/** Items one person is allowed to see. */
export function itemsFor(items: AttentionItem[], roles: readonly Role[]): AttentionItem[] {
  const groups = groupsFor(roles);
  return items.filter((i) => groups.includes(i.group));
}
