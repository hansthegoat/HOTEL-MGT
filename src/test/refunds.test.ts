import { describe, expect, it } from "vitest";
import {
  REFUND_OWNER_LIMIT,
  checkRefundAmount,
  checkRefundReason,
  groupOf,
  kindsAllowed,
  readBack,
  roomLeft,
  whyCannotDecide,
  whyCannotRecordBank,
  type DecidableRefund,
} from "@/features/refunds/rules";
import { buildAttentionItems } from "@/features/attention/build";
import type { AttentionInputs } from "@/lib/api/attention";
import { canVisit, isNotYetBuilt } from "@/lib/operations";
import { formatCedis } from "@/lib/utils";

const refund = (over: Partial<DecidableRefund> = {}): DecidableRefund => ({
  status: "requested",
  amount: 480,
  requestedBy: "ama",
  paymentRecordedBy: "ama",
  ...over,
});

describe("how much of a payment can still be refunded", () => {
  it("counts approved, sent and completed refunds, not requested, rejected or failed ones", () => {
    expect(
      roomLeft(1500, [
        { amount: 1000, status: "approved" },
        { amount: 100, status: "completed" },
        { amount: 200, status: "requested" },
        { amount: 300, status: "rejected" },
        { amount: 400, status: "failed" },
      ]),
    ).toBe(400);
  });
  it("never goes below zero and has no float drift", () => {
    expect(roomLeft(100, [{ amount: 100.1, status: "sent" }])).toBe(0);
    expect(roomLeft(0.3, [{ amount: 0.1, status: "sent" }])).toBe(0.2);
  });
});

describe("the amount typed for a refund", () => {
  it("accepts a normal amount up to what is left, including all of it", () => {
    expect(checkRefundAmount("480", 480)).toEqual({ ok: true, value: 480 });
    expect(checkRefundAmount("150.50", 480)).toEqual({ ok: true, value: 150.5 });
  });
  it("refuses empty, zero, negative, words and three decimals", () => {
    for (const bad of ["", "0", "0.00", "-5", "abc", "10.123"]) expect(checkRefundAmount(bad, 480).ok).toBe(false);
  });
  it("refuses more than the payment has left", () => {
    const r = checkRefundAmount("480.01", 480);
    expect(r.ok).toBe(false);
    expect(checkRefundAmount("1", 0).ok).toBe(false);
  });
  it("needs a real reason", () => {
    expect(checkRefundReason("  ").ok).toBe(false);
    expect(checkRefundReason("ab").ok).toBe(false);
    expect(checkRefundReason("Cancelled in time").ok).toBe(true);
    expect(checkRefundReason("x".repeat(301)).ok).toBe(false);
  });
});

describe("who may ask for a refund", () => {
  it("lets reception ask for deposit refunds only", () => {
    expect(kindsAllowed(["Reception"])).toEqual(["deposit"]);
  });
  it("lets owner, manager and finance ask for any kind", () => {
    for (const r of ["Owner", "Manager", "Finance/Admin"] as const) expect(kindsAllowed([r])).toHaveLength(4);
  });
  it("lets housekeeping and maintenance ask for nothing", () => {
    expect(kindsAllowed(["Housekeeping", "Maintenance"])).toEqual([]);
  });
});

describe("who may approve a refund", () => {
  const manager = { id: "kojo", roles: ["Manager" as const] };
  const owner = { id: "owner", roles: ["Owner" as const] };
  it("lets a different manager approve under the limit", () => {
    expect(whyCannotDecide(refund(), manager, "approve")).toBe("");
  });
  it("never lets reception or finance approve", () => {
    expect(whyCannotDecide(refund(), { id: "x", roles: ["Reception"] }, "approve")).toMatch(/owner or a manager/);
    expect(whyCannotDecide(refund(), { id: "x", roles: ["Finance/Admin"] }, "approve")).toMatch(/owner or a manager/);
    expect(whyCannotDecide(refund(), { id: "x", roles: ["Finance/Admin"] }, "reject")).toMatch(/owner or a manager/);
  });
  it("never lets the person who asked decide", () => {
    expect(whyCannotDecide(refund({ requestedBy: "kojo" }), manager, "approve")).toMatch(/You asked/);
    expect(whyCannotDecide(refund({ requestedBy: "kojo" }), manager, "reject")).toMatch(/You asked/);
  });
  it("never lets the person who took the payment decide", () => {
    expect(whyCannotDecide(refund({ paymentRecordedBy: "kojo" }), manager, "approve")).toMatch(/You took this payment/);
  });
  it("needs the owner above the limit, but a manager may still turn it down", () => {
    const big = refund({ amount: REFUND_OWNER_LIMIT + 0.01 });
    expect(whyCannotDecide(big, manager, "approve")).toMatch(/need the owner/);
    expect(whyCannotDecide(big, manager, "reject")).toBe("");
    expect(whyCannotDecide(big, owner, "approve")).toBe("");
  });
  it("allows exactly the limit for a manager", () => {
    expect(whyCannotDecide(refund({ amount: REFUND_OWNER_LIMIT }), manager, "approve")).toBe("");
  });
  it("does nothing once decided", () => {
    expect(whyCannotDecide(refund({ status: "rejected" }), manager, "approve")).toMatch(/already been decided/);
  });
  it("a person with several roles gets the strictest rule that applies to them", () => {
    const both = { id: "ama", roles: ["Reception" as const, "Manager" as const] };
    expect(whyCannotDecide(refund({ requestedBy: "ama" }), both, "approve")).toMatch(/You asked/);
  });
});

describe("who may record a bank refund", () => {
  it("never the person who approved it", () => {
    expect(whyCannotRecordBank("kojo", { id: "kojo", roles: ["Manager"] })).toMatch(/You approved/);
    expect(whyCannotRecordBank("kojo", { id: "efua", roles: ["Finance/Admin"] })).toBe("");
    expect(whyCannotRecordBank("kojo", { id: "x", roles: ["Reception"] })).toMatch(/Only finance/);
  });
});

describe("wording", () => {
  it("reads back the amount, the guest, how it goes back and who asked", () => {
    expect(readBack({ amount: 480, guest: "Kofi Mensah", paymentMethod: "MoMo", requestedByName: "Ama Owusu" }, formatCedis(480))).toBe(
      "Refund GH₵ 480 to Kofi Mensah's MoMo? Asked for by Ama.",
    );
  });
  it("groups failed refunds with the approved ones", () => {
    expect(groupOf("failed")).toBe("approved");
    expect(groupOf("requested")).toBe("waiting");
    expect(groupOf("completed")).toBe("done");
  });
});

describe("where refunds appear in the app", () => {
  it("is a real screen for owner, manager and finance, and not for reception or housekeeping", () => {
    expect(isNotYetBuilt("/finance/refunds")).toBe(false);
    expect(canVisit("Owner", "/finance/refunds")).toBe(true);
    expect(canVisit("Manager", "/finance/refunds")).toBe(true);
    expect(canVisit("Finance/Admin", "/finance/refunds")).toBe(true);
    expect(canVisit("Reception", "/finance/refunds")).toBe(false);
    expect(canVisit("Housekeeping", "/finance/refunds")).toBe(false);
  });
});

describe("the owner's attention list", () => {
  const base: AttentionInputs = {
    today: "2026-11-18",
    checkouts: [],
    bookingEvents: [],
    stays: [],
    faults: [],
    units: [],
    nightAudits: [],
    staffChanges: [],
    skipped: ["night_audit"],
    names: {},
  };
  it("shows a refund waiting for approval, and covers the deposit item for the same booking", () => {
    const items = buildAttentionItems({
      ...base,
      deposits: [{ id: "res1", kind: "refund", guest: "Kofi Mensah", room: "Room 2", amount: 480, checkIn: "2026-12-10", at: "2026-11-18T08:00:00Z" }],
      refunds: [{ id: "rf1", reservationId: "res1", kind: "deposit", status: "requested", amount: 480, guest: "Kofi Mensah", by: "Ama Owusu", at: "2026-11-18T08:00:00Z" }],
    });
    expect(items.map((i) => i.id)).toEqual(["refund:rf1"]);
    expect(items[0]!.sentence).toBe("Refund waiting for approval: GH₵ 480 back to Kofi Mensah.");
    expect(items[0]!.link).toEqual({ to: "/finance/refunds" });
  });
  it("ignores refunds that are already approved", () => {
    const items = buildAttentionItems({
      ...base,
      refunds: [{ id: "rf2", reservationId: "res2", kind: "goodwill", status: "approved", amount: 50, guest: "A", by: null, at: "2026-11-18T08:00:00Z" }],
    });
    expect(items).toHaveLength(0);
  });
});
