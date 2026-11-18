import { describe, expect, it } from "vitest";
import { buildAttentionItems } from "@/features/attention/build";
import type { AttentionInputs } from "@/lib/api/attention";
import { depositLine, depositOutcomeNote, isAdvanceBooking, readDeposit, refundRule, timeLeft } from "@/features/bookings/deposit";
import { canCancel, matchesFilter } from "@/features/bookings/status";

// Accra is UTC+0 all year, so an arrival date starts at 00:00 UTC on that date.
const at = (iso: string) => new Date(iso);

describe("the 48-hour rule (Accra time)", () => {
  it("refunds at exactly 48 hours before the arrival date starts", () => {
    expect(refundRule("2026-12-10", at("2026-12-08T00:00:00Z"))).toBe("refund");
  });
  it("keeps the deposit one minute inside 48 hours", () => {
    expect(refundRule("2026-12-10", at("2026-12-08T00:01:00Z"))).toBe("kept");
  });
  it("refunds a cancellation well ahead", () => {
    expect(refundRule("2026-12-10", at("2026-11-18T09:00:00Z"))).toBe("refund");
  });
  it("keeps the deposit when cancelled on the arrival day or after", () => {
    expect(refundRule("2026-12-10", at("2026-12-10T08:00:00Z"))).toBe("kept");
    expect(refundRule("2026-12-10", at("2026-12-11T08:00:00Z"))).toBe("kept");
  });
});

describe("advance bookings", () => {
  it("only a later arrival date owes a deposit", () => {
    const now = at("2026-11-18T10:00:00Z");
    expect(isAdvanceBooking("2026-11-18", now)).toBe(false);
    expect(isAdvanceBooking("2026-11-19", now)).toBe(true);
  });
});

describe("deposit words", () => {
  const stamp = new Date(2026, 10, 19, 14, 0).toISOString(); // Thu 19 Nov 2026, 14:00 local
  it("says what a waiting booking owes and by when", () => {
    expect(depositLine({ status: "waiting", due: 480, dueBy: stamp })?.text).toBe("Waiting for deposit · GH₵ 480 by Thu 14:00");
  });
  it("words the other states", () => {
    expect(depositLine({ status: "paid", due: 480, dueBy: stamp })?.label).toBe("Deposit paid");
    expect(depositLine({ status: "refund_due", due: 480, dueBy: stamp })?.label).toBe("Deposit to refund");
    expect(depositLine({ status: "kept", due: 480, dueBy: stamp })?.label).toBe("Deposit kept");
    expect(depositLine({ status: "released", due: 480, dueBy: stamp })?.label).toBe("Hold released — no deposit");
  });
  it("shows nothing for a booking with no deposit", () => {
    expect(depositLine({ status: "not_needed", due: null, dueBy: null })).toBeNull();
  });
  it("tells the time left in plain words", () => {
    const now = at("2026-11-18T10:00:00Z");
    expect(timeLeft("2026-11-18T15:00:00Z", now)).toBe("About 5 hours left.");
    expect(timeLeft("2026-11-18T10:20:00Z", now)).toBe("Less than an hour left (20 minutes).");
    expect(timeLeft("2026-11-18T09:00:00Z", now)).toMatch(/deadline has passed/);
  });
  it("treats missing columns as no deposit", () => {
    expect(readDeposit({})).toEqual({ status: "not_needed", due: null, dueBy: null });
    expect(readDeposit({ deposit_status: "banana" }).status).toBe("not_needed");
  });
  it("explains what cancelling does to a paid deposit", () => {
    const paid = { status: "paid", due: 480, dueBy: null } as const;
    expect(depositOutcomeNote("cancel", paid, "2026-12-10", at("2026-11-18T09:00:00Z"))).toMatch(/marked to refund/);
    expect(depositOutcomeNote("cancel", paid, "2026-12-10", at("2026-12-09T09:00:00Z"))).toMatch(/is kept/);
    expect(depositOutcomeNote("no_show", paid, "2026-12-10", at("2026-12-10T09:00:00Z"))).toMatch(/is kept/);
  });
});

describe("the bookings list", () => {
  const today = at("2026-11-18T10:00:00Z");
  const waiting = { status: "Pending", checkIn: "2026-12-01", checkOut: "2026-12-03", depositStatus: "waiting" };
  it("has a Waiting for deposit filter that matches only waiting bookings", () => {
    expect(matchesFilter(waiting, "deposit", today)).toBe(true);
    expect(matchesFilter({ ...waiting, status: "Confirmed", depositStatus: "paid" }, "deposit", today)).toBe(false);
  });
  it("a waiting booking can be cancelled", () => {
    expect(canCancel("Pending")).toBe(true);
  });
});

describe("owner attention", () => {
  const base: AttentionInputs = {
    today: "2026-11-18", checkouts: [], bookingEvents: [], stays: [], faults: [], units: [], nightAudits: [], staffChanges: [],
    skipped: ["night_audit"], names: {},
  };
  it("skips cleanly when there are no deposit rows at all", () => {
    expect(buildAttentionItems(base)).toEqual([]);
  });
  it("lists a deposit to refund and a released hold", () => {
    const items = buildAttentionItems({
      ...base,
      deposits: [
        { id: "a", kind: "refund", guest: "Ama Mensah", room: "Room 3", amount: 480, checkIn: "2026-12-10", at: "2026-11-17T08:00:00Z" },
        { id: "b", kind: "released", guest: "Kofi Boateng", room: "Room 5", amount: 480, checkIn: "2026-12-01", at: "2026-11-18T08:00:00Z" },
      ],
    });
    expect(items.find((i) => i.id === "deposit-refund:a")?.sentence).toMatch(/Ama Mensah's deposit of GH₵ 480 is to be refunded/);
    expect(items.find((i) => i.id === "hold-released:b")?.sentence).toMatch(/released: no deposit within 24 hours/);
  });
});
