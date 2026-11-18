import { describe, expect, it } from "vitest";
import { buildAttentionItems, groupsFor, itemsFor } from "@/features/attention/build";
import { auditChanges, describeAudit, kindOfTable } from "@/features/audit/describe";
import { staffChangeFromAudit, type AttentionInputs } from "@/lib/api/attention";
import { canVisit } from "@/lib/operations";

const base: AttentionInputs = {
  today: "2026-11-18",
  checkouts: [],
  bookingEvents: [],
  stays: [],
  faults: [],
  units: [],
  nightAudits: [{ businessDate: "2026-11-17", status: "closed" }],
  cashShifts: [],
  staffChanges: [],
  skipped: [],
  names: { u1: "Esi Boateng" },
};

describe("buildAttentionItems", () => {
  it("says who left owing, why, and links to the booking", () => {
    const items = buildAttentionItems({
      ...base,
      checkouts: [{ id: "r1", guest: "Kofi Mensah", room: "Room 3", owing: 300, leftOwing: 300, reason: "pay_later", note: null, at: "2026-11-17T10:42:00Z", byId: "u1" }],
    });
    expect(items).toHaveLength(1);
    expect(items[0]!.sentence).toContain("Kofi Mensah left owing");
    expect(items[0]!.sentence).toContain("will pay later");
    expect(items[0]!.who).toBe("Esi");
    expect(items[0]!.link).toEqual({ to: "/reservations/$id", params: { id: "r1" } });
  });

  it("flags a missing night audit for yesterday and nothing when it is closed", () => {
    expect(buildAttentionItems(base)).toHaveLength(0);
    const items = buildAttentionItems({ ...base, nightAudits: [] });
    expect(items[0]!.group).toBe("audit");
  });

  it("only flags cancellations that have money on the bill", () => {
    const ev = { id: 1, reservationId: "r2", event: "cancelled" as const, reason: "guest ill", by: "Ama Owusu", at: "2026-11-17T09:00:00Z", guest: "Yaw", room: "Room 1", old: null, next: null };
    expect(buildAttentionItems({ ...base, bookingEvents: [{ ...ev, onBill: 0 }] })).toHaveLength(0);
    expect(buildAttentionItems({ ...base, bookingEvents: [{ ...ev, onBill: 150 }] })[0]!.sentence).toContain("still on the bill");
  });

  it("flags a shortened stay but not a longer one", () => {
    const mk = (id: number, outDay: string) => ({
      id, reservationId: "r3", event: "changed" as const, reason: "left early", by: "Ama", at: "2026-11-17T09:00:00Z", guest: "Yaw", room: "R1", onBill: 0,
      old: { unitId: "u", checkIn: "2026-11-20", checkOut: "2026-11-24" },
      next: { unitId: "u", checkIn: "2026-11-20", checkOut: outDay },
    });
    expect(buildAttentionItems({ ...base, bookingEvents: [mk(1, "2026-11-22")] })[0]!.sentence).toContain("shortened from 4 nights to 2 nights");
    expect(buildAttentionItems({ ...base, bookingEvents: [mk(2, "2026-11-26")] })).toHaveLength(0);
  });

  it("gives Finance only money items and other roles nothing", () => {
    const items = buildAttentionItems({
      ...base,
      nightAudits: [],
      checkouts: [{ id: "r1", guest: "K", room: "R", owing: 10, leftOwing: 10, reason: null, note: null, at: "2026-11-17T10:00:00Z", byId: null }],
    });
    expect(itemsFor(items, ["Finance/Admin"]).map((i) => i.group)).toEqual(["money"]);
    expect(groupsFor(["Reception"])).toEqual([]);
  });

  it("reads role changes out of an audit row", () => {
    const c = staffChangeFromAudit({
      id: 9, at: "2026-11-17T08:00:00Z", actor_name: "Iddo", action: "update",
      old_data: { full_name: "Ama Owusu", roles: ["reception", "finance"], active: true },
      new_data: { full_name: "Ama Owusu", roles: ["reception"], active: true },
    });
    expect(c?.kind).toBe("roles");
    expect(c?.removed).toEqual(["finance"]);
  });
});

describe("describeAudit", () => {
  it("writes plain sentences", () => {
    expect(describeAudit({ action: "update", table: "units", oldData: { name: "Room 103", rate: 300 }, newData: { name: "Room 103", rate: 350 } })).toBe("Changed Room 103 rate");
    expect(describeAudit({ action: "insert", table: "payments", oldData: null, newData: { amount: 300, method: "cash", status: "confirmed" } })).toContain("cash");
    expect(
      describeAudit({ action: "update", table: "staff", oldData: { full_name: "Ama Owusu", roles: ["reception", "finance"] }, newData: { full_name: "Ama Owusu", roles: ["reception"] } }),
    ).toBe("Removed Ama's Finance role");
    expect(describeAudit({ action: "update", table: "mystery_table", oldData: null, newData: null })).toBe("Changed mystery table");
  });

  it("sorts tables into kinds", () => {
    expect(kindOfTable("payments")).toBe("money");
    expect(kindOfTable("units")).toBe("rooms");
    expect(kindOfTable("screen_lock")).toBe("other");
  });

  it("lists changes without ids or raw JSON", () => {
    const list = auditChanges({
      action: "update",
      oldData: { id: "abc", folio_id: "x", rate: 300, status: "ready" },
      newData: { id: "abc", folio_id: "x", rate: 350, status: "ready" },
    });
    expect(list).toHaveLength(1);
    expect(list[0]!.label).toBe("Rate");
    expect(list[0]!.after).toContain("350");
  });
});

describe("who can open the new screens", () => {
  it("allows owner, manager and finance only", () => {
    for (const p of ["/attention", "/audit"]) {
      expect(canVisit("Owner", p)).toBe(true);
      expect(canVisit("Manager", p)).toBe(true);
      expect(canVisit("Finance/Admin", p)).toBe(true);
      expect(canVisit("Reception", p)).toBe(false);
      expect(canVisit("Housekeeping", p)).toBe(false);
    }
  });
});
