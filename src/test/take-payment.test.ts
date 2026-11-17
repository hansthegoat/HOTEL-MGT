import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { checkAmount, cleanAmountInput } from "@/features/payments/amount";
import {
  NO_DRAWER_MESSAGE,
  PAYMENTS_NOT_SWITCHED_ON_MESSAGE,
  needsOpenDrawer,
  paymentError,
  recordCashPayment,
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

describe("payment errors", () => {
  it("passes our own rule messages through unchanged", () => {
    expect(paymentError({ code: "P0001", message: "Nothing is owed on this booking" })).toBe("Nothing is owed on this booking");
  });
  it("says taking payments is not switched on when the function is missing", () => {
    expect(paymentError(new NeedsDatabaseUpdateError("record_cash_payment"))).toBe(PAYMENTS_NOT_SWITCHED_ON_MESSAGE);
  });
  it("recognises the no-open-drawer refusal", () => {
    const e = { code: "P0001", message: NO_DRAWER_MESSAGE };
    expect(needsOpenDrawer(e)).toBe(true);
    expect(paymentError(e)).toBe("Open your cash drawer first");
    expect(needsOpenDrawer({ code: "P0001", message: "Something else" })).toBe(false);
  });
  it("maps network and permission failures to plain sentences", () => {
    expect(paymentError(new TypeError("Failed to fetch"))).toMatch(/Nothing was saved/);
    expect(paymentError({ code: "42501", message: "x" })).toMatch(/not allowed/);
  });
});

describe("recordCashPayment", () => {
  it("sends booking, amount and request id and maps the receipt", async () => {
    rpc.mockResolvedValue({ data: { payment_id: "p1", receipt_no: "MCI-000001", amount: 300, balance: 0, changed: true }, error: null });
    const r = await recordCashPayment("res-1", 300, "req-1");
    expect(rpc).toHaveBeenCalledWith("record_cash_payment", { p_reservation_id: "res-1", p_amount: 300, p_request_id: "req-1" });
    expect(r).toEqual({ paymentId: "p1", receiptNo: "MCI-000001", amount: 300, balance: 0, changed: true });
  });
  it("turns a missing function into NeedsDatabaseUpdateError", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } });
    await expect(recordCashPayment("r", 1, "q")).rejects.toBeInstanceOf(NeedsDatabaseUpdateError);
  });
});
