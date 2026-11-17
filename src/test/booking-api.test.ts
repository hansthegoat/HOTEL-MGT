import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const from = vi.fn();
vi.mock("@/lib/supabase", () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) },
}));

import { cancelReservation, changeReservation, createReservation, markNoShow } from "@/lib/api/reservations";
import { NEEDS_DB_UPDATE_MESSAGE, NeedsDatabaseUpdateError } from "@/lib/api/rpc";
import { friendlyError } from "@/lib/errors";

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
});

const input = { requestId: "req-1", unitId: "u1", checkIn: "2026-12-01", checkOut: "2026-12-03", guestId: "g1" };

describe("createReservation", () => {
  it("sends one function call with the request id and no charge fields", async () => {
    const result = { reservation_id: "r1", guest_id: "g1", folio_id: "f1", changed: true };
    rpc.mockResolvedValue({ data: result, error: null });
    await expect(createReservation(input)).resolves.toEqual(result);
    expect(rpc).toHaveBeenCalledWith("create_reservation", {
      p_request_id: "req-1", p_unit_id: "u1", p_check_in: "2026-12-01", p_check_out: "2026-12-03",
      p_guest_id: "g1", p_guest_name: null, p_guest_phone: null, p_guest_email: null,
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("turns a double booking into a readable message", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "HMS03", message: "This unit is already booked for those dates." } });
    const err = await createReservation(input).catch((e) => e);
    expect(friendlyError(err)).toBe("This unit is already booked for those dates.");
  });

  it("falls back to the old path when the function is missing, and never posts a charge", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } });
    const inserted: Record<string, unknown[]> = {};
    const query = (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "gt", "lt", "limit"]) q[m] = () => q;
      q["insert"] = (row: unknown) => {
        (inserted[table] ??= []).push(row);
        return q;
      };
      q["single"] = async () => ({
        data: { id: table === "folios" ? "f1" : table === "reservations" ? "r1" : "p1" },
        error: null,
      });
      q["then"] = (res: (v: unknown) => unknown) => res({ data: [], error: null });
      return q;
    };
    from.mockImplementation(query);

    const r = await createReservation(input);
    expect(r).toMatchObject({ reservation_id: "r1", folio_id: "f1" });
    expect(warn).toHaveBeenCalled();
    expect(inserted["charges"]).toBeUndefined();
    expect(inserted["reservations"]?.[0]).toMatchObject({ balance: 0, status: "confirmed" });
    expect(inserted["folios"]?.[0]).toMatchObject({ balance: 0 });
    warn.mockRestore();
  });

  it("rethrows real errors without falling back", async () => {
    const e = { code: "42501", message: "no" };
    rpc.mockResolvedValue({ data: null, error: e });
    await expect(createReservation(input)).rejects.toBe(e);
    expect(from).not.toHaveBeenCalled();
  });
});

describe("cancel, no-show and change", () => {
  it("cancelReservation passes the reason", async () => {
    rpc.mockResolvedValue({ data: { reservation_id: "r1", status: "cancelled", changed: true }, error: null });
    await cancelReservation("r1", "Guest called");
    expect(rpc).toHaveBeenCalledWith("cancel_reservation", { p_reservation_id: "r1", p_reason: "Guest called" });
  });

  it("markNoShow passes the reason", async () => {
    rpc.mockResolvedValue({ data: { reservation_id: "r1", changed: true }, error: null });
    await markNoShow("r1", "Did not arrive");
    expect(rpc).toHaveBeenCalledWith("mark_no_show", { p_reservation_id: "r1", p_reason: "Did not arrive" });
  });

  it("changeReservation sends room, dates and reason", async () => {
    rpc.mockResolvedValue({ data: { reservation_id: "r1", changed: true }, error: null });
    await changeReservation("r1", { unitId: "u2", checkIn: "2026-12-02", checkOut: "2026-12-04", reason: "Guest request" });
    expect(rpc).toHaveBeenCalledWith("change_reservation", {
      p_reservation_id: "r1", p_unit_id: "u2", p_check_in: "2026-12-02", p_check_out: "2026-12-04", p_reason: "Guest request",
    });
  });

  it("says a database update is needed when the function is missing", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42883", message: "function does not exist" } });
    const err = await cancelReservation("r1", "x y z").catch((e) => e);
    expect(err).toBeInstanceOf(NeedsDatabaseUpdateError);
    expect(friendlyError(err)).toBe(NEEDS_DB_UPDATE_MESSAGE);
  });

  it("shows the availability message when a change collides", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "HMS03", message: "That unit is already booked for those dates." } });
    const err = await changeReservation("r1", { unitId: "u2", checkIn: "a", checkOut: "b", reason: "xyz" }).catch((e) => e);
    expect(friendlyError(err)).toMatch(/already booked/);
  });
});
