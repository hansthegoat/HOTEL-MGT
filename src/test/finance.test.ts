import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  getFinance,
  resetFinance,
  createRequest,
  openMockGateway,
  requestRefund,
  refundApproval,
  manualRefund,
  closeDay,
  termsLocked,
  businessDate,
  canFinanceVisit,
} from "@/lib/finance";
import { updateReservation } from "@/lib/mock-data";
beforeEach(() => {
  vi.useFakeTimers();
  resetFinance();
});
afterEach(() => {
  resetFinance();
  vi.useRealTimers();
});
describe("Financial theft controls", () => {
  it("recomputes request amount and ignores a forged amount", () => {
    const s = getFinance();
    const q = s.requests.find((q) => q.id === "PR-003");
    if (!q) throw Error("Missing request");
    q.status = "Cancelled";
    const forged = { reservationId: q.reservationId, delivery: "manual", hours: 24, amount: 1 };
    const result = createRequest(forged, "Manager");
    expect(result.amount).toBe(1152);
  });
  it("cannot post from a click and confirms only after 3 seconds", () => {
    const s = getFinance();
    openMockGateway("PR-003", "Success", "Manager");
    expect(s.requests.find((q) => q.id === "PR-003")?.status).toBe("Viewed");
    vi.advanceTimersByTime(2999);
    expect(s.requests.find((q) => q.id === "PR-003")?.status).toBe("Viewed");
    vi.advanceTimersByTime(1);
    expect(s.requests.find((q) => q.id === "PR-003")?.status).toBe("Paid");
    expect(s.payments.at(-1)?.events.map((e) => e.text)).toContain("Signature verified");
  });
  it("binds refund destination to original payment despite a forged destination", () => {
    const forged = {
      paymentId: "P-002",
      amount: 400,
      reason: "Guest requested",
      notes: "",
      confirmed: true,
      beneficiary: "attacker",
    };
    const r = requestRefund(forged, "Manager");
    expect(r.beneficiary).toBe("Card •••• 4242 · expires 09/27");
    expect(r.reference).toBe("PSK-2401-KO91");
  });
  it("requires source confirmation checkbox", () => {
    expect(() =>
      requestRefund(
        { paymentId: "P-002", amount: 400, reason: "Cancellation", notes: "", confirmed: false },
        "Manager",
      ),
    ).toThrow();
  });
  it("requires owner-only exact manual exception phrase and evidence", () => {
    const input = {
      paymentId: "P-008",
      reason: "Provider cannot return funds",
      evidence: "E-123",
      beneficiary: "Owner verified account",
      responsibility: true,
      phrase: "REFUND EXCEPTION",
    };
    expect(() => manualRefund(input, "Manager")).toThrow("Owner");
    expect(() => manualRefund({ ...input, phrase: "refund exception" }, "Owner")).toThrow();
    expect(() => manualRefund({ ...input, evidence: "" }, "Owner")).toThrow();
    expect(manualRefund(input, "Owner").status).toBe("Pending Approval");
  });
  it("locks paid rate, dates and unit through the update command", () => {
    const p = getFinance().payments[0];
    if (!p) throw Error("Missing payment");
    expect(termsLocked(p.reservationId)).toBe(true);
    expect(() => updateReservation(p.reservationId, { total: 1 })).toThrow("locked");
    expect(() => updateReservation(p.reservationId, { unitId: "402" })).toThrow("locked");
    expect(() => updateReservation(p.reservationId, { checkOut: new Date() })).toThrow("locked");
  });
  it("blocks day closing with variance", () => {
    const d = getFinance().days[0];
    if (!d) throw Error("Missing day");
    d.variance = 1;
    expect(() => closeDay(businessDate(), "close business day", "Manager")).toThrow("variances");
    expect(d.status).toBe("Open");
  });
  it("requires close business day phrase", () => {
    getFinance().matches.forEach((m) => (m.status = "Matched"));
    expect(() => closeDay(businessDate(), "close", "Manager")).toThrow("Typed");
    closeDay(businessDate(), "close business day", "Manager");
    expect(getFinance().days[0]?.status).toBe("Closed");
  });
  it("routes >500 to owner and >2000 or >50 percent to dual approval", () => {
    expect(refundApproval(500, 2000)).toBe("None");
    expect(refundApproval(501, 2000)).toBe("Owner");
    expect(refundApproval(2001, 10000)).toBe("Owner + Finance");
    expect(refundApproval(501, 1000)).toBe("Owner + Finance");
  });
  it("denies Finance to operational roles and limits reception", () => {
    expect(canFinanceVisit("Housekeeping", "/finance")).toBe(false);
    expect(canFinanceVisit("Maintenance", "/finance")).toBe(false);
    expect(canFinanceVisit("Reception", "/finance/refunds")).toBe(false);
    expect(canFinanceVisit("Reception", "/finance/payment-requests")).toBe(true);
  });
});
