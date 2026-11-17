import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { checkInReservation, checkoutReservation, BalanceReasonRequiredError } from "@/lib/api/reservations";
import { confirmPayment } from "@/lib/api/finance";

beforeEach(() => rpc.mockReset());

describe("checkoutReservation", () => {
  it("throws BalanceReasonRequiredError carrying the server's amount on HMS01", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "HMS01", message: "reason required", hint: "250.5" } });
    const err = await checkoutReservation("r1").catch((e) => e);
    expect(err).toBeInstanceOf(BalanceReasonRequiredError);
    expect(err.owed).toBe(250.5);
  });

  it("passes the reason and note through, and null when absent", async () => {
    rpc.mockResolvedValue({ data: { reservation_id: "r1", status: "checked_out", changed: true }, error: null });
    await checkoutReservation("r1", { reason: "other", note: "Invoice to company" });
    expect(rpc).toHaveBeenLastCalledWith("checkout_reservation", {
      p_reservation_id: "r1",
      p_balance_reason: "other",
      p_balance_note: "Invoice to company",
    });
    await checkoutReservation("r2");
    expect(rpc).toHaveBeenLastCalledWith("checkout_reservation", {
      p_reservation_id: "r2",
      p_balance_reason: null,
      p_balance_note: null,
    });
  });

  it("rethrows other server errors untouched", async () => {
    const e = { code: "P0001", message: "Not checked in" };
    rpc.mockResolvedValue({ data: null, error: e });
    await expect(checkoutReservation("r1")).rejects.toBe(e);
  });
});

describe("checkInReservation", () => {
  it("calls check_in_reservation with the id and returns the result", async () => {
    const result = { reservation_id: "r1", status: "checked_in", changed: true };
    rpc.mockResolvedValue({ data: result, error: null });
    await expect(checkInReservation("r1")).resolves.toEqual(result);
    expect(rpc).toHaveBeenCalledWith("check_in_reservation", { p_reservation_id: "r1" });
  });

  it("surfaces errors", async () => {
    const e = { code: "P0001", message: "Room is not ready" };
    rpc.mockResolvedValue({ data: null, error: e });
    await expect(checkInReservation("r1")).rejects.toBe(e);
  });
});

describe("confirmPayment", () => {
  it("calls confirm_payment with the payment id", async () => {
    rpc.mockResolvedValue({ data: { changed: true }, error: null });
    await expect(confirmPayment("p1")).resolves.toEqual({ changed: true });
    expect(rpc).toHaveBeenCalledWith("confirm_payment", { p_payment_id: "p1" });
  });

  it("surfaces errors", async () => {
    const e = { code: "42501", message: "denied" };
    rpc.mockResolvedValue({ data: null, error: e });
    await expect(confirmPayment("p1")).rejects.toBe(e);
  });
});
