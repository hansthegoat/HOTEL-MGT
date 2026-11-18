import { describe, expect, it } from "vitest";
import {
  auditDays,
  bookings,
  moneyIn,
  nightsInPeriod,
  occupancy,
  periodFor,
  roomRevenue,
  safeDiv,
  stillOwed,
  type ResRow,
} from "@/features/reports/calc";

const res = (o: Partial<ResRow>): ResRow => ({
  id: "r",
  guest: "G",
  unit: "1",
  checkIn: "2026-11-10",
  checkOut: "2026-11-12",
  status: "checked_out",
  balance: 0,
  createdAt: "2026-11-01T10:00:00Z",
  cancelledAt: null,
  checkedOutAt: null,
  ...o,
});

describe("periods in Accra time", () => {
  const now = new Date("2026-11-18T10:00:00Z"); // a Wednesday
  it("today, yesterday, week, month", () => {
    expect(periodFor("today", now)).toMatchObject({ from: "2026-11-18", to: "2026-11-18" });
    expect(periodFor("yesterday", now).from).toBe("2026-11-17");
    expect(periodFor("week", now)).toMatchObject({ from: "2026-11-16", to: "2026-11-18" });
    expect(periodFor("month", now).from).toBe("2026-11-01");
    expect(periodFor("last-month", now)).toMatchObject({ from: "2026-10-01", to: "2026-10-31" });
  });
  it("custom is ordered and never in the future", () => {
    expect(periodFor("custom", now, { from: "2026-11-20", to: "2026-11-05" })).toMatchObject({ from: "2026-11-05", to: "2026-11-18" });
  });
});

describe("occupancy", () => {
  const p = { from: "2026-11-10", to: "2026-11-12" };
  it("counts nights inside the period only", () => {
    expect(nightsInPeriod({ checkIn: "2026-11-09", checkOut: "2026-11-11" }, p)).toBe(1);
    expect(nightsInPeriod({ checkIn: "2026-11-12", checkOut: "2026-11-15" }, p)).toBe(1);
    expect(nightsInPeriod({ checkIn: "2026-11-01", checkOut: "2026-11-05" }, p)).toBe(0);
  });
  it("is occupied over rooms x days", () => {
    const o = occupancy([res({}), res({ status: "cancelled" })], 2, p);
    expect(o).toMatchObject({ occupied: 2, available: 6 });
    expect(o.rate).toBeCloseTo(33.33, 1);
  });
  it("never divides by zero", () => {
    expect(occupancy([], 0, p).rate).toBeNull();
    expect(safeDiv(5, 0)).toBeNull();
    expect(roomRevenue([], p).adr).toBeNull();
    expect(bookings([], p).avgStay).toBeNull();
  });
});

describe("revenue, money, bookings", () => {
  const p = { from: "2026-11-10", to: "2026-11-11" };
  it("ADR is revenue over room-nights", () => {
    const r = roomRevenue(
      [
        { amount: 200, at: "2026-11-10T03:00:00Z" },
        { amount: 300, at: "2026-11-11T03:00:00Z" },
        { amount: 999, at: "2026-11-12T03:00:00Z" },
      ],
      p,
    );
    expect(r).toEqual({ revenue: 500, nights: 2, adr: 250 });
  });
  it("splits confirmed money by method and keeps waiting apart", () => {
    const m = moneyIn(
      [
        { id: "1", amount: 100, method: "momo", status: "confirmed", at: "2026-11-10T09:00:00Z", guest: "A", reservationId: null },
        { id: "2", amount: 50, method: "bank_transfer", status: "pending", at: "2026-11-10T09:00:00Z", guest: "B", reservationId: null },
      ],
      p,
    );
    expect(m.confirmedTotal).toBe(100);
    expect(m.waitingTotal).toBe(50);
    expect(m.byMethod.find((x) => x.id === "momo")).toMatchObject({ total: 100, count: 1 });
    expect(m.byDay).toHaveLength(2);
  });
  it("counts bookings, same-day arrivals and average stay", () => {
    const b = bookings([res({ createdAt: "2026-11-10T08:00:00Z", checkIn: "2026-11-10", checkOut: "2026-11-13" })], p);
    expect(b).toMatchObject({ newCount: 1, sameDay: 1, advance: 0, avgStay: 3 });
  });
  it("still owed lists only checked-out balances", () => {
    expect(stillOwed([res({ balance: 40 }), res({ balance: 0 }), res({ status: "checked_in", balance: 90 })]).total).toBe(40);
  });
});

describe("night audit days", () => {
  it("does not count today as missed", () => {
    const a = auditDays([{ businessDate: "2026-11-16", status: "closed" }], { from: "2026-11-16", to: "2026-11-18" }, "2026-11-18");
    expect(a).toMatchObject({ total: 2, closed: 1, notClosed: ["2026-11-17"] });
  });
});
