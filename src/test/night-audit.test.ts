import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import {
  NOT_SWITCHED_ON_MESSAGE,
  currentBusinessDate,
  mapDay,
  mapResult,
  nightAuditError,
  runNightAudit,
} from "@/lib/api/night-audit";

beforeEach(() => rpc.mockReset());

describe("night audit business date (Accra)", () => {
  it("is still yesterday before 06:00 and today after", () => {
    expect(currentBusinessDate(new Date("2026-11-18T03:00:00Z"))).toBe("2026-11-17");
    expect(currentBusinessDate(new Date("2026-11-17T22:00:00Z"))).toBe("2026-11-17");
    expect(currentBusinessDate(new Date("2026-11-18T06:30:00Z"))).toBe("2026-11-18");
  });
});

describe("night audit results", () => {
  it("reads the function result and its exceptions", () => {
    const r = mapResult({
      business_date: "2026-11-17",
      already_closed: false,
      rooms_charged: 3,
      amount_charged: "900",
      closed_at: "2026-11-18T03:00:00Z",
      closed_by_name: "Ama",
      exceptions: [{ kind: "no_rate", message: "Room 103 has no rate", reservation_id: "r1", room: "103" }],
    });
    expect(r.roomsCharged).toBe(3);
    expect(r.amountCharged).toBe(900);
    expect(r.exceptions[0]).toMatchObject({ kind: "no_rate", room: "103", reservationId: "r1" });
  });

  it("tolerates an old or empty row", () => {
    const d = mapDay({ id: "a", business_date: "2026-11-16", status: "scheduled", results: null });
    expect(d.roomsCharged).toBe(0);
    expect(d.exceptions).toEqual([]);
    expect(d.runByScheduler).toBe(false);
  });
});

describe("running it", () => {
  it("asks the server for the business date only", async () => {
    rpc.mockResolvedValue({ data: { rooms_charged: 1 }, error: null });
    await runNightAudit("2026-11-17");
    expect(rpc).toHaveBeenCalledWith("run_night_audit", { p_business_date: "2026-11-17" });
  });

  it("says the new audit is not switched on when the function is missing", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "nope" } });
    const err = await runNightAudit("2026-11-17").catch((e) => e);
    expect(nightAuditError(err)).toBe(NOT_SWITCHED_ON_MESSAGE);
  });
});
