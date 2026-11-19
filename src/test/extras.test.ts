import { describe, expect, it } from "vitest";
import {
  canAddExtra,
  canVoidExtra,
  clampQuantity,
  draftAmount,
  draftProblem,
  isPriceOverride,
  readBack,
  summariseBill,
  type ChargeRow,
  type Service,
} from "@/features/extras/extras-logic";
import { buildAttentionItems } from "@/features/attention/build";
import type { AttentionInputs } from "@/lib/api/attention";
import { canVisit } from "@/lib/operations";

const water: Service = { id: "s1", name: "Bottled water", category: "drinks", price: 10, active: true };

const charge = (o: Partial<ChargeRow>): ChargeRow => ({
  id: Math.random().toString(36).slice(2),
  description: "Room charge - 201",
  amount: 300,
  createdAt: "2026-11-17T20:00:00Z",
  businessDate: "2026-11-17",
  kind: null,
  category: null,
  quantity: null,
  unitPrice: null,
  listPrice: null,
  priceOverride: false,
  priceReason: null,
  afterCheckout: false,
  createdBy: null,
  createdByName: null,
  voidedAt: null,
  voidedByName: null,
  voidReason: null,
  ...o,
});

describe("summariseBill", () => {
  it("puts room nights first and extras under them, with totals that include extras", () => {
    const bill = summariseBill([
      charge({ id: "n2", businessDate: "2026-11-18" }),
      charge({ id: "e1", kind: "extra", description: "2 × Bottled water", amount: 20, category: "drinks" }),
      charge({ id: "n1", businessDate: "2026-11-17" }),
    ]);
    expect(bill.rooms.map((c) => c.id)).toEqual(["n1", "n2"]);
    expect(bill.extras.map((c) => c.id)).toEqual(["e1"]);
    expect(bill.roomTotal).toBe(600);
    expect(bill.extrasTotal).toBe(20);
    expect(bill.charged).toBe(620);
  });

  it("keeps a voided extra on the bill but stops counting it, and hides the void line", () => {
    const charges = [
      charge({}),
      charge({ id: "e1", kind: "extra", description: "1 × Laundry", amount: 45.5, voidedAt: "2026-11-18T09:00:00Z" }),
      charge({ id: "v1", kind: "extra_void", description: "Void: 1 × Laundry", amount: -45.5 }),
      charge({ id: "e2", kind: "extra", description: "3 × Bottled water", amount: 30 }),
    ];
    const bill = summariseBill(charges);
    expect(bill.extras.map((c) => c.id)).toEqual(["e1", "e2"]);
    expect(bill.extrasTotal).toBe(30);
    expect(bill.charged).toBe(330);
    // Same as adding up every row, which is how the folio balance is kept
    expect(bill.charged).toBe(charges.reduce((s, c) => s + c.amount, 0));
  });

  it("counts old up-front charges and their reversals as room money", () => {
    const bill = summariseBill([charge({ description: "Stay charge", amount: 1500 }), charge({ description: "Reversal - up-front", amount: -1500 })]);
    expect(bill.roomTotal).toBe(0);
  });

  it("adds money without floating point noise", () => {
    const bill = summariseBill([charge({ kind: "extra", amount: 0.1 }), charge({ kind: "extra", amount: 0.2 })]);
    expect(bill.extrasTotal).toBe(0.3);
  });
});

describe("extra drafts", () => {
  const base = { service: water, name: "", quantity: 2, unitPrice: 10, reason: "" };
  it("reads back the line before it is saved", () => {
    expect(readBack(base, "201", "Akosua Mensah")).toBe("Add 2 × Bottled water, GH₵ 20, to Room 201 — Akosua Mensah");
    expect(readBack({ ...base, service: null, name: "Phone charger", quantity: 1, unitPrice: 50 }, "Room 3", "Kofi")).toBe(
      "Add 1 × Phone charger, GH₵ 50, to Room 3 — Kofi",
    );
  });
  it("needs no reason at the list price", () => {
    expect(isPriceOverride(base)).toBe(false);
    expect(draftProblem(base)).toBeNull();
    expect(draftAmount(base)).toBe(20);
  });
  it("needs a reason for a different price or a custom line", () => {
    expect(isPriceOverride({ ...base, unitPrice: 8 })).toBe(true);
    expect(draftProblem({ ...base, unitPrice: 8 })).toBe("Say why the price is different from the list.");
    expect(draftProblem({ ...base, unitPrice: 8, reason: "Regular guest" })).toBeNull();
    expect(draftProblem({ ...base, service: null, name: "Charger" })).toBe("Say why this extra is not on the price list.");
  });
  it("needs a reason after check-out even at the list price", () => {
    expect(draftProblem(base, true)).toBe("Say why this is added after check-out.");
  });
  it("refuses empty prices and silly numbers", () => {
    expect(draftProblem({ ...base, unitPrice: 0 })).toMatch(/price/);
    expect(draftProblem({ ...base, quantity: 0 })).toMatch(/between 1 and 50/);
    expect(draftProblem({ ...base, service: null, name: "x", reason: "because" })).toBe("Say what the extra is.");
    expect(clampQuantity(99)).toBe(50);
    expect(clampQuantity(-3)).toBe(1);
  });
});

describe("who may add and void extras", () => {
  it("reception while staying; only a manager after check-out; nobody before arrival", () => {
    expect(canAddExtra(["Reception"], "Checked In")).toBe(true);
    expect(canAddExtra(["Reception"], "Checked Out")).toBe(false);
    expect(canAddExtra(["Manager"], "Checked Out")).toBe(true);
    expect(canAddExtra(["Owner"], "Confirmed")).toBe(false);
    expect(canAddExtra(["Housekeeping"], "Checked In")).toBe(false);
  });
  it("voids need a manager or owner who did not add the extra", () => {
    const c = { kind: "extra" as const, voidedAt: null, createdBy: "u1" };
    expect(canVoidExtra(["Manager"], "u2", c)).toBe(true);
    expect(canVoidExtra(["Manager"], "u1", c)).toBe(false);
    expect(canVoidExtra(["Reception"], "u2", c)).toBe(false);
    expect(canVoidExtra(["Owner"], "u2", { ...c, voidedAt: "2026-11-18" })).toBe(false);
    expect(canVoidExtra(["Owner"], "u2", { ...c, kind: null })).toBe(false);
  });
  it("only owner and manager keep the price list", () => {
    expect(canVisit("Manager", "/extras")).toBe(true);
    expect(canVisit("Reception", "/extras")).toBe(false);
    expect(canVisit("Finance/Admin", "/extras")).toBe(false);
  });
});

describe("attention items for extras and check-ins without an ID", () => {
  const base: AttentionInputs = {
    today: "2026-11-18",
    checkouts: [],
    bookingEvents: [],
    stays: [],
    faults: [],
    units: [],
    nightAudits: [{ businessDate: "2026-11-17", status: "closed" }],
    staffChanges: [],
    skipped: [],
    names: {},
  };
  const extra = {
    id: "c1",
    reservationId: "r1",
    guest: "Akosua Mensah",
    room: "201",
    description: "1 × Bottled water",
    amount: 5,
    listPrice: 10,
    unitPrice: 5,
    priceOverride: true,
    afterCheckout: false,
    reason: "Regular guest",
    by: "Ama Owusu",
    at: "2026-11-18T10:00:00Z",
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
  };

  it("flags a price override with the list price and the reason", () => {
    const items = buildAttentionItems({ ...base, extras: [extra] });
    expect(items).toHaveLength(1);
    expect(items[0]!.sentence).toBe(
      "Akosua Mensah (201) was charged GH₵ 5 for 1 × Bottled water, at GH₵ 5 each instead of the list price GH₵ 10 — reason: Regular guest.",
    );
    expect(items[0]!.who).toBe("Ama");
    expect(items[0]!.group).toBe("money");
  });

  it("shows a void as its own item", () => {
    const items = buildAttentionItems({
      ...base,
      extras: [{ ...extra, priceOverride: false, voidedAt: "2026-11-18T11:00:00Z", voidedBy: "Kofi Boateng", voidReason: "Wrong room" }],
    });
    expect(items.map((i) => i.id)).toEqual(["extra-void:c1"]);
    expect(items[0]!.sentence).toMatch(/voided\) — reason: Wrong room/);
    expect(items[0]!.who).toBe("Kofi");
  });

  it("flags a check-in without an ID as urgent", () => {
    const items = buildAttentionItems({
      ...base,
      idOverrides: [{ reservationId: "r2", guest: "Yaw", room: "202", reason: "Passport at embassy", by: "Kofi Boateng", at: "2026-11-18T12:00:00Z" }],
    });
    expect(items[0]!.urgent).toBe(true);
    expect(items[0]!.sentence).toBe("Yaw was checked in to 202 without an ID — reason: Passport at embassy.");
  });
});
