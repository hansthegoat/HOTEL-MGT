import { describe, expect, it } from "vitest";
import {
  payoutHeadline,
  payoutStatus,
  reconcile,
  type AppPayment,
  type PsSettlement,
  type PsTransaction,
  type ReconInputs,
} from "@/features/reconciliation/match";
import { owingLines, telHref } from "@/features/finance/outstanding";
import { buildAttentionItems } from "@/features/attention/build";
import type { AttentionInputs } from "@/lib/api/attention";
import { canVisit, isNotYetBuilt } from "@/lib/operations";

const NOW = new Date("2026-11-20T12:00:00Z");

const pay = (over: Partial<AppPayment> = {}): AppPayment => ({
  id: "p1",
  reference: "MCI-PS-AAA111",
  amount: 250,
  status: "confirmed",
  method: "momo",
  viaPaystack: true,
  confirmedAt: "2026-11-18T10:00:00Z",
  createdAt: "2026-11-18T09:59:00Z",
  guest: "Ama Mensah",
  reservationId: "res1",
  receiptNo: "R-1",
  ...over,
});
const tx = (over: Partial<PsTransaction> = {}): PsTransaction => ({
  paystackId: "t1",
  settlementId: "s1",
  reference: "MCI-PS-AAA111",
  amount: 25000,
  fees: 488,
  currency: "GHS",
  status: "success",
  paidAt: "2026-11-18T10:00:00Z",
  ...over,
});
const settlement = (over: Partial<PsSettlement> = {}): PsSettlement => ({
  id: "s1",
  status: "success",
  currency: "GHS",
  totalProcessed: 25000,
  totalFees: 488,
  deductions: null,
  totalAmount: 24512,
  effectiveAmount: 24512,
  settlementDate: "2026-11-19T00:00:00.000Z",
  itemCount: 1,
  itemTotal: 1,
  ...over,
});
const inputs = (over: Partial<ReconInputs> = {}): ReconInputs => ({
  settlements: [settlement()],
  items: [tx()],
  transactions: [tx({ settlementId: null })],
  payments: [pay()],
  coveredFrom: "2026-10-16T00:00:00Z",
  ...over,
});

describe("payout matching", () => {
  it("passes a payout that equals its payments minus fees", () => {
    const r = reconcile(inputs(), NOW);
    expect(r.problems).toEqual([]);
    expect(r.payouts[0]!.items[0]!.state).toBe("ok");
    expect(payoutHeadline(r.payouts[0]!)).toBe("Paid to your bank on Thu 19 Nov: GH₵ 245.12, the 1 payment matches");
  });

  it("says all N payments match", () => {
    const r = reconcile(
      inputs({
        settlements: [settlement({ totalProcessed: 50000, totalFees: 976, totalAmount: 49024, effectiveAmount: 49024, itemCount: 2, itemTotal: 2 })],
        items: [tx(), tx({ paystackId: "t2", reference: "MCI-PS-BBB222" })],
        payments: [pay(), pay({ id: "p2", reference: "mci-ps-bbb222 " })],
      }),
      NOW,
    );
    expect(r.problems).toEqual([]);
    expect(payoutHeadline(r.payouts[0]!)).toContain("all 2 payments match");
  });

  it("flags a Paystack payment the app does not have", () => {
    const r = reconcile(inputs({ payments: [] }), NOW);
    expect(r.payouts[0]!.items[0]!.state).toBe("not_in_app");
    expect(r.problems.map((p) => p.kind)).toEqual(["not_in_app"]);
    expect(r.problems[0]!.sentence).toBe("Paystack took GH₵ 250 (reference MCI-PS-AAA111) that is not in the app.");
  });

  it("flags money from another system on the same Paystack account", () => {
    const r = reconcile(inputs({ items: [tx({ reference: "SHOP-123" })], transactions: [] }), NOW);
    expect(r.payouts[0]!.items[0]!.state).toBe("other_system");
  });

  it("flags an amount that differs", () => {
    const r = reconcile(inputs({ payments: [pay({ amount: 200 })] }), NOW);
    expect(r.payouts[0]!.items[0]!.state).toBe("amount_mismatch");
    expect(r.problems[0]!.sentence).toBe("Ama Mensah: the app says GH₵ 200, Paystack says GH₵ 250.");
  });

  it("flags a payment Paystack took but the app still shows as waiting", () => {
    const r = reconcile(inputs({ payments: [pay({ status: "pending", confirmedAt: null })] }), NOW);
    expect(r.payouts[0]!.items[0]!.state).toBe("not_confirmed");
    expect(r.problems[0]!.sentence).toContain("still shows that payment as waiting");
  });

  it("flags a payout whose total is not its payments minus fees", () => {
    const r = reconcile(inputs({ settlements: [settlement({ effectiveAmount: 20000 })] }), NOW);
    const p = r.problems.find((x) => x.kind === "payout_total");
    expect(p?.sentence).toBe("The Thu 19 Nov payout of GH₵ 200 does not add up: its payments minus fees come to GH₵ 245.12.");
    expect(payoutHeadline(r.payouts[0]!)).toContain("1 problem to look at");
  });

  it("accepts deductions that explain the difference, but still reports them", () => {
    const r = reconcile(inputs({ settlements: [settlement({ deductions: 5000, effectiveAmount: 19512 })] }), NOW);
    expect(r.problems.map((p) => p.kind)).toEqual(["payout_deductions"]);
  });

  it("flags a payout that could not be loaded in full instead of a wrong total", () => {
    const r = reconcile(inputs({ settlements: [settlement({ itemTotal: 3, totalProcessed: 75000 })] }), NOW);
    expect(r.problems.map((p) => p.kind)).toEqual(["payout_incomplete"]);
  });

  it("flags a confirmed payment that is in no payout after the grace days", () => {
    const late = pay({ id: "p9", reference: "MCI-PS-LATE", confirmedAt: "2026-11-10T10:00:00Z" });
    const fresh = pay({ id: "p10", reference: "MCI-PS-FRESH", confirmedAt: "2026-11-19T10:00:00Z" });
    const r = reconcile(inputs({ payments: [pay(), late, fresh] }), NOW);
    expect(r.loose.map((p) => p.id)).toEqual(["recon:unsettled:p9"]);
    expect(r.loose[0]!.sentence).toBe("Ama Mensah paid GH₵ 250 on Tue 10 Nov, and it is not in any Paystack payout 10 days later.");
  });

  it("does not judge payouts before Paystack has ever been read", () => {
    const late = pay({ id: "p9", reference: "MCI-PS-LATE", confirmedAt: "2026-11-10T10:00:00Z" });
    const r = reconcile(inputs({ settlements: [], items: [], transactions: [], payments: [late], coveredFrom: null }), NOW);
    expect(r.problems).toEqual([]);
  });

  it("flags a successful Paystack payment not yet paid out that the app never marked paid", () => {
    const r = reconcile(
      inputs({
        settlements: [],
        items: [],
        transactions: [tx({ settlementId: null, paystackId: "t5", reference: "MCI-PS-MISSED" })],
        payments: [pay({ reference: "MCI-PS-MISSED", status: "pending", confirmedAt: null })],
      }),
      NOW,
    );
    expect(r.loose.map((p) => p.kind)).toEqual(["not_confirmed"]);
  });

  it("lists bank transfers apart and never checks them against Paystack", () => {
    const bank = pay({ id: "b1", reference: "BANK-REF", method: "bank_transfer", viaPaystack: false, confirmedAt: "2026-11-01T10:00:00Z" });
    const r = reconcile(inputs({ payments: [pay(), bank] }), NOW);
    expect(r.bankTransfers.map((b) => b.id)).toEqual(["b1"]);
    expect(r.problems).toEqual([]);
  });

  it("keeps problem ids stable between runs", () => {
    const a = reconcile(inputs({ payments: [] }), NOW).problems.map((p) => p.id);
    const b = reconcile(inputs({ payments: [] }), new Date("2026-11-21T12:00:00Z")).problems.map((p) => p.id);
    expect(a).toEqual(b);
  });
});

describe("who still owes", () => {
  const row = {
    guest: "Kofi",
    phone: "024 123 4567",
    room: "Room 1",
    checkIn: "2026-11-10",
    checkOut: "2026-11-12",
    reason: null,
    note: null,
  };
  it("puts the oldest debt first and counts the days", () => {
    const lines = owingLines(
      [
        { ...row, reservationId: "a", status: "checked_in", owed: 100, checkedOutAt: null, checkIn: "2026-11-18" },
        { ...row, reservationId: "b", status: "checked_out", owed: 300, checkedOutAt: "2026-11-12T11:00:00Z", reason: "pay_later" },
        { ...row, reservationId: "c", status: "checked_out", owed: 0, checkedOutAt: "2026-11-01T11:00:00Z" },
      ],
      NOW,
    );
    expect(lines.map((l) => l.reservationId)).toEqual(["b", "a"]);
    expect(lines[0]!.days).toBe(8);
    expect(lines[0]!.why).toBe("will pay later");
  });
  it("makes a dialable number", () => {
    expect(telHref("+233 24 123-4567")).toBe("tel:+233241234567");
  });
});

describe("finance exceptions from the attention list", () => {
  const base: AttentionInputs = {
    today: "2026-11-20",
    checkouts: [],
    bookingEvents: [],
    stays: [],
    faults: [],
    units: [],
    nightAudits: [],
    staffChanges: [],
    skipped: ["night_audit"],
    names: { u1: "Esi Boateng" },
  };
  it("turns payout problems into money items linking to the payouts screen", () => {
    const items = buildAttentionItems({ ...base, reconciliation: inputs({ payments: [] }) }, NOW);
    expect(items).toHaveLength(1);
    expect(items[0]!).toMatchObject({ group: "money", icon: "payout", urgent: true, link: { to: "/finance/reconciliation" } });
  });
  it("flags repeated failed payments on one booking, and a person confirming money at night", () => {
    const items = buildAttentionItems(
      {
        ...base,
        payments: [
          { id: "f1", reservationId: "r1", guest: "Yaw", method: "momo", status: "failed", amount: 100, createdAt: "2026-11-19T10:00:00Z", confirmedAt: null, confirmedById: null },
          { id: "f2", reservationId: "r1", guest: "Yaw", method: "momo", status: "failed", amount: 100, createdAt: "2026-11-19T10:05:00Z", confirmedAt: null, confirmedById: null },
          { id: "c1", reservationId: "r2", guest: "Abena", method: "bank_transfer", status: "confirmed", amount: 900, createdAt: "2026-11-19T23:00:00Z", confirmedAt: "2026-11-19T23:40:00Z", confirmedById: "u1" },
          { id: "c2", reservationId: "r3", guest: "Akua", method: "bank_transfer", status: "confirmed", amount: 900, createdAt: "2026-11-19T10:00:00Z", confirmedAt: "2026-11-19T10:40:00Z", confirmedById: "u1" },
        ],
      },
      NOW,
    );
    expect(items.map((i) => i.id).sort()).toEqual(["failed-repeat:r1:2", "offhours:c1"]);
    expect(items.find((i) => i.id === "offhours:c1")!.sentence).toBe(
      "Esi confirmed a GH₵ 900 bank transfer for Abena at 23:40, outside normal hours.",
    );
  });
  it("flags room charges the night audit skipped, and refunds that failed", () => {
    const items = buildAttentionItems(
      {
        ...base,
        skippedCharges: [{ businessDate: "2026-11-19", reservationId: "r4", kind: "no_rate", message: "Room 103 has no rate, so no room charge was posted for Efua" }],
        refunds: [{ id: "rf", reservationId: "r5", kind: "goodwill", status: "failed", amount: 50, guest: "Kwame", by: null, at: "2026-11-19T10:00:00Z" }],
      },
      NOW,
    );
    expect(items.map((i) => i.id).sort()).toEqual(["charge-skipped:2026-11-19:r4", "refund-failed:rf"]);
  });
});

describe("finance screens are real", () => {
  it("opens outstanding, payouts, exceptions and the money home to owner, manager and finance only", () => {
    for (const p of ["/finance", "/finance/outstanding", "/finance/reconciliation", "/finance/exceptions"]) {
      expect(isNotYetBuilt(p)).toBe(false);
      for (const role of ["Owner", "Manager", "Finance/Admin"] as const) expect(canVisit(role, p)).toBe(true);
      for (const role of ["Reception", "Housekeeping", "Maintenance"] as const) expect(canVisit(role, p)).toBe(false);
    }
  });
  it("still hides invoices and credit notes", () => {
    expect(isNotYetBuilt("/finance/invoices")).toBe(true);
    expect(isNotYetBuilt("/finance/credit-notes")).toBe(true);
  });
});

describe("payout status sentence", () => {
  const two = {
    settlements: [settlement({ totalProcessed: 50000, totalFees: 976, totalAmount: 49024, effectiveAmount: 49024, itemCount: 2, itemTotal: 2 })],
    items: [tx(), tx({ paystackId: "t2", reference: "MCI-PS-BBB222" })],
    payments: [pay(), pay({ id: "p2", reference: "MCI-PS-BBB222" })],
  };
  it("says all payments arrived, with the count", () => {
    expect(payoutStatus(reconcile(inputs(two), NOW), true)).toEqual({ tone: "good", sentence: "All 2 payments arrived in your bank" });
    expect(payoutStatus(reconcile(inputs(), NOW), true).sentence).toBe("The 1 payment arrived in your bank");
  });
  it("says how many payments have not been paid out yet", () => {
    const late = (id: string) => pay({ id, reference: `MCI-PS-${id}`, confirmedAt: "2026-11-10T10:00:00Z" });
    const s = payoutStatus(reconcile(inputs({ payments: [pay(), late("L1"), late("L2")] }), NOW), true);
    expect(s.tone).toBe("bad");
    expect(s.sentence).toBe("2 payments have not been paid out yet");
    expect(s.next).toBeTruthy();
  });
  it("counts other mismatches, and both kinds together", () => {
    expect(payoutStatus(reconcile(inputs({ payments: [pay({ amount: 200 })] }), NOW), true).sentence).toBe("1 thing does not match");
    const late = pay({ id: "p9", reference: "MCI-PS-LATE", confirmedAt: "2026-11-10T10:00:00Z" });
    expect(payoutStatus(reconcile(inputs({ payments: [pay({ amount: 200 }), late] }), NOW), true).sentence).toBe(
      "1 payment has not been paid out yet, and 1 thing does not match",
    );
  });
  it("says nothing to check, or not checked yet", () => {
    const empty = reconcile(inputs({ settlements: [], items: [], transactions: [], payments: [] }), NOW);
    expect(payoutStatus(empty, true)).toEqual({ tone: "none", sentence: "Nothing to check yet" });
    expect(payoutStatus(empty, false).tone).toBe("none");
    expect(payoutStatus(empty, false).sentence).toBe("Not checked with Paystack yet");
  });
  it("says money on its way, and a failed payout", () => {
    expect(payoutStatus(reconcile(inputs({ settlements: [settlement({ status: "pending" })] }), NOW), true).sentence).toBe(
      "1 payment is on the way to your bank, and it matches",
    );
    const failed = payoutStatus(reconcile(inputs({ settlements: [settlement({ status: "failed" })] }), NOW), true);
    expect(failed).toMatchObject({ tone: "bad", sentence: "1 payout to your bank failed" });
  });
});
