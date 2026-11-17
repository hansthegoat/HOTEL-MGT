import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import {
  DENOMINATIONS,
  cedisToPesewas,
  lineTotalPesewas,
  pesewasToCedis,
  toCount,
  totalPesewas,
} from "@/lib/cash-count";
import {
  NOT_SWITCHED_ON_MESSAGE,
  cashShiftError,
  closeCashShift,
  getMyCashShift,
  mapShift,
  openCashShift,
  readShiftRows,
  reviewCashShift,
} from "@/lib/api/cash-shifts";
import { NeedsDatabaseUpdateError } from "@/lib/api/rpc";

beforeEach(() => rpc.mockReset());

describe("denomination counter maths", () => {
  it("adds notes and coins exactly, in pesewas", () => {
    // 2 x 200 + 1 x 50 + 3 x 20 + 4 x 5 + 1 x 2 + 3 x 50p = 400 + 50 + 60 + 20 + 2 + 1.50
    const total = totalPesewas({ n200: 2, n50: 1, n20: 3, n5: 4, c2: 1, c50: 3 });
    expect(total).toBe(53350);
    expect(pesewasToCedis(total)).toBe(533.5);
  });

  it("treats blanks, junk and negatives as nothing and floors decimals", () => {
    expect(toCount("")).toBe(0);
    expect(toCount(undefined)).toBe(0);
    expect(toCount("abc")).toBe(0);
    expect(toCount(-4)).toBe(0);
    expect(toCount("3.9")).toBe(3);
    expect(toCount("007")).toBe(7);
  });

  it("does not drift on pesewa coins (0.1 + 0.2 style sums)", () => {
    expect(totalPesewas({ c10: 3, c20: 1 })).toBe(50);
    expect(pesewasToCedis(totalPesewas({ c10: 1, c20: 2 }))).toBe(0.5);
    expect(pesewasToCedis(totalPesewas({ c10: 7 }, "0.2"))).toBe(0.9);
  });

  it("adds the 'anything else' amount in cedis and ignores bad input", () => {
    expect(cedisToPesewas("12.5")).toBe(1250);
    expect(cedisToPesewas("1,000.05")).toBe(100005);
    expect(cedisToPesewas("-3")).toBe(0);
    expect(cedisToPesewas("x")).toBe(0);
    expect(totalPesewas({ n10: 1 }, "3.50")).toBe(1350);
  });

  it("gives one line value per denomination and an empty sheet is zero", () => {
    const twenty = DENOMINATIONS.find((d) => d.key === "n20")!;
    expect(lineTotalPesewas(twenty, "3")).toBe(6000);
    expect(totalPesewas({})).toBe(0);
  });

  it("lists every note from GH₵ 200 down to GH₵ 5 and coins, largest first, with unique keys", () => {
    const values = DENOMINATIONS.map((d) => d.pesewas);
    expect([...values].sort((a, b) => b - a)).toEqual(values);
    expect(new Set(DENOMINATIONS.map((d) => d.key)).size).toBe(DENOMINATIONS.length);
    expect(values[0]).toBe(20000);
  });
});

describe("cash shift api", () => {
  it("sends only the counted amount when closing, and returns the server's result", async () => {
    rpc.mockResolvedValue({
      data: { id: "s1", closed_at: "2026-11-17T18:00:00Z", opening_float: "200", counted_amount: 380, expected_amount: 400.5, difference: -20.5, needs_attention: true },
      error: null,
    });
    const r = await closeCashShift(380);
    expect(rpc).toHaveBeenCalledWith("close_cash_shift", { p_counted: 380 });
    expect(r).toMatchObject({ openingFloat: 200, counted: 380, expected: 400.5, difference: -20.5, needsAttention: true });
  });

  it("opens with the counted float and reviews with a note", async () => {
    rpc.mockResolvedValue({ data: { id: "s1", opened_at: "2026-11-17T08:02:00Z" }, error: null });
    await expect(openCashShift(200)).resolves.toEqual({ id: "s1", openedAt: "2026-11-17T08:02:00Z" });
    expect(rpc).toHaveBeenLastCalledWith("open_cash_shift", { p_float: 200 });
    rpc.mockResolvedValue({ data: { id: "s1", status: "reviewed" }, error: null });
    await reviewCashShift("s1", "Counted again");
    expect(rpc).toHaveBeenLastCalledWith("review_cash_shift", { p_id: "s1", p_note: "Counted again" });
  });

  it("my open shift carries a payments count and no expected amount", async () => {
    rpc.mockResolvedValue({ data: { id: "s1", opened_at: "2026-11-17T08:02:00Z", opening_float: 200, cash_payments_count: 3 }, error: null });
    const mine = await getMyCashShift();
    expect(mine).toEqual({ id: "s1", openedAt: "2026-11-17T08:02:00Z", openingFloat: 200, cashPaymentsCount: 3 });
    expect(mine).not.toHaveProperty("expected");
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(getMyCashShift()).resolves.toBeNull();
  });

  it("maps database rows, keeping an open shift's expected amount empty", () => {
    const s = mapShift({ id: "a", opened_by: "u", opened_by_name: "Ama", opening_float: "150.00", opened_at: "t", status: "open", expected_amount: null, difference: null });
    expect(s).toMatchObject({ openedByName: "Ama", openingFloat: 150, expected: null, difference: null, needsAttention: false, status: "open" });
  });
});

describe("error mapping", () => {
  it("shows the database's own plain sentence for rules we wrote (P0001)", () => {
    expect(cashShiftError({ code: "P0001", message: "You cannot review a shift you ran yourself. Ask someone else to review it." })).toBe(
      "You cannot review a shift you ran yourself. Ask someone else to review it.",
    );
    expect(cashShiftError({ code: "P0001", message: "Open your cash shift before taking cash" })).toBe("Open your cash shift before taking cash");
  });

  it("explains permission errors in plain words", () => {
    expect(cashShiftError({ code: "42501", message: "Only the owner, a manager or finance can review a cash shift" })).toMatch(/not allowed/i);
  });

  it("says cash shifts are not switched on when the function or table is missing", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const err = await getMyCashShift().catch((e) => e);
    expect(err).toBeInstanceOf(NeedsDatabaseUpdateError);
    expect(cashShiftError(err)).toBe(NOT_SWITCHED_ON_MESSAGE);
    expect(() => readShiftRows({ data: null, error: { code: "PGRST205" } })).toThrow(NeedsDatabaseUpdateError);
    expect(() => readShiftRows({ data: null, error: { code: "42P01" } })).toThrow(NeedsDatabaseUpdateError);
  });

  it("keeps network and unknown errors plain", () => {
    expect(cashShiftError(new TypeError("Failed to fetch"))).toMatch(/Nothing was saved/);
    expect(cashShiftError({ code: "XX000", message: "internal" })).toMatch(/Something went wrong/);
  });
});
