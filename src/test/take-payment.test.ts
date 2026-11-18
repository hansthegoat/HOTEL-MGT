import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { checkAmount, checkBankReference, checkCompanyName, checkPaidOn, cleanAmountInput } from "@/features/payments/amount";
import {
  BANK_TRANSFERS_NOT_SWITCHED_ON_MESSAGE,
  PaystackNotConnectedError,
  paymentError,
  recordBankTransfer,
  startPaystackPayment,
} from "@/lib/api/payments";
import { NeedsDatabaseUpdateError } from "@/lib/api/rpc";

beforeEach(() => rpc.mockReset());

describe("amount validation", () => {
  it("accepts whole and two-decimal amounts up to what is owed", () => {
    expect(checkAmount("300", 300)).toEqual({ ok: true, value: 300 });
    expect(checkAmount("150.50", 300)).toEqual({ ok: true, value: 150.5 });
    expect(checkAmount("0.1", 0.1)).toEqual({ ok: true, value: 0.1 });
  });
  it("refuses empty, zero and non-numbers in plain words", () => {
    expect(checkAmount("", 300)).toMatchObject({ ok: false });
    expect(checkAmount("0", 300)).toMatchObject({ ok: false, message: "The amount must be more than zero." });
    expect(checkAmount("abc", 300)).toMatchObject({ ok: false });
    expect(checkAmount("1.234", 300)).toMatchObject({ ok: false });
  });
  it("refuses more than is owed and says how much is owed", () => {
    const r = checkAmount("300.01", 300);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("GH₵ 300");
  });
  it("does not trip on floating point (0.1 + 0.2 style amounts)", () => {
    expect(checkAmount("0.3", 0.1 + 0.2)).toEqual({ ok: true, value: 0.3 });
  });
  it("cleans typed input to digits, one dot and two decimals", () => {
    expect(cleanAmountInput("1,2a0")).toBe("120");
    expect(cleanAmountInput("12.345")).toBe("12.34");
    expect(cleanAmountInput("1.2.3")).toBe("1.23");
  });
});

describe("bank transfer fields", () => {
  it("needs a bank reference, trimmed", () => {
    expect(checkBankReference("   ")).toMatchObject({ ok: false });
    expect(checkBankReference("  GCB 123  ")).toEqual({ ok: true, value: "GCB 123" });
    expect(checkBankReference("x".repeat(61))).toMatchObject({ ok: false });
  });
  it("needs a company name", () => {
    expect(checkCompanyName("")).toMatchObject({ ok: false });
    expect(checkCompanyName(" Acme Ltd ")).toEqual({ ok: true, value: "Acme Ltd" });
  });
  it("accepts today and the past, refuses the future and nonsense dates", () => {
    expect(checkPaidOn("2026-11-18", "2026-11-18")).toEqual({ ok: true, value: "2026-11-18" });
    expect(checkPaidOn("2026-11-01", "2026-11-18")).toMatchObject({ ok: true });
    expect(checkPaidOn("2026-11-19", "2026-11-18")).toMatchObject({ ok: false, message: "The date paid cannot be in the future." });
    expect(checkPaidOn("2026-02-31", "2026-11-18")).toMatchObject({ ok: false });
    expect(checkPaidOn("", "2026-11-18")).toMatchObject({ ok: false });
  });
});

describe("Paystack (not connected yet)", () => {
  it("startPaystackPayment throws PaystackNotConnectedError and never touches the database", async () => {
    await expect(startPaystackPayment({ reservationId: "r", amount: 100, method: "momo", requestId: "q" })).rejects.toBeInstanceOf(PaystackNotConnectedError);
    await expect(startPaystackPayment({ reservationId: "r", amount: 100, method: "card", requestId: "q" })).rejects.toBeInstanceOf(PaystackNotConnectedError);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("payment errors", () => {
  it("passes our own rule messages through unchanged", () => {
    expect(paymentError({ code: "P0001", message: "A bank transfer with this reference is already recorded" })).toBe(
      "A bank transfer with this reference is already recorded",
    );
  });
  it("says bank transfers are not switched on when the function is missing", () => {
    expect(paymentError(new NeedsDatabaseUpdateError("record_bank_transfer"))).toBe(BANK_TRANSFERS_NOT_SWITCHED_ON_MESSAGE);
    expect(BANK_TRANSFERS_NOT_SWITCHED_ON_MESSAGE).toMatch(/not switched on yet/);
  });
  it("maps network and permission failures to plain sentences", () => {
    expect(paymentError(new TypeError("Failed to fetch"))).toMatch(/Nothing was saved/);
    expect(paymentError({ code: "42501", message: "x" })).toMatch(/not allowed/);
  });
});

describe("recordBankTransfer", () => {
  it("sends booking, amount, reference, date and request id and maps the receipt", async () => {
    rpc.mockResolvedValue({ data: { payment_id: "p1", receipt_no: "MCI-000001", amount: 2000, status: "pending", changed: true }, error: null });
    const r = await recordBankTransfer({ reservationId: "res-1", amount: 2000, bankReference: " 12345678 ", paidOn: "2026-11-18", requestId: "req-1", payerName: "Acme Ltd" });
    expect(rpc).toHaveBeenCalledWith("record_bank_transfer", {
      p_reservation_id: "res-1",
      p_amount: 2000,
      p_bank_reference: "12345678",
      p_paid_on: "2026-11-18",
      p_request_id: "req-1",
      p_payer_name: "Acme Ltd",
    });
    expect(r).toEqual({ paymentId: "p1", receiptNo: "MCI-000001", amount: 2000, status: "pending", changed: true });
  });
  it("turns a missing function into NeedsDatabaseUpdateError", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } });
    await expect(recordBankTransfer({ reservationId: "r", amount: 1, bankReference: "x", paidOn: "2026-11-18", requestId: "q" })).rejects.toBeInstanceOf(
      NeedsDatabaseUpdateError,
    );
  });
});
