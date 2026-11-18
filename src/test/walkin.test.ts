import { describe, expect, it, vi } from "vitest";
import {
  bookThenCheckIn,
  clampNights,
  isRoomTaken,
  leaveDate,
  leaveLabel,
  normalisePhone,
  phoneKey,
  pickWalkInRooms,
  type WalkInUnit,
} from "@/features/walkin/walkin-logic";

describe("phone numbers", () => {
  it.each(["024 123 4567", "0241234567", "+233 24 123 4567", "233241234567", "(024) 123-4567"])("normalises %s", (raw) => {
    expect(normalisePhone(raw)).toEqual({ ok: true, value: "+233241234567" });
  });
  it.each(["12345", "abc", "024 123 456", "+44 20 7946 0958", "0041234567"])("refuses %s with an example", (raw) => {
    const r = normalisePhone(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("024 123 4567");
  });
  it("matches stored numbers however they were typed", () => {
    expect(phoneKey("+233241234567")).toBe(phoneKey("024 123 4567"));
  });
});

describe("nights", () => {
  it("works out the leave date and label", () => {
    const from = new Date(2026, 10, 16);
    expect(leaveLabel("2026-11-19")).toBe("Thu 19 Nov");
    expect(leaveDate(from, 3).getDate()).toBe(19);
    expect(leaveDate(from, 1).getDate()).toBe(17);
  });
  it("keeps nights between 1 and 30", () => {
    expect(clampNights(0)).toBe(1);
    expect(clampNights(-4)).toBe(1);
    expect(clampNights(99)).toBe(30);
    expect(clampNights(Number.NaN)).toBe(1);
  });
});

const unit = (id: string, status: WalkInUnit["status"]) => ({ id, name: id, status }) as WalkInUnit;

describe("rooms for a walk-in", () => {
  it("offers ready rooms with nobody booked tonight; cleaning rooms are ready soon", () => {
    const units = [unit("101", "Ready"), unit("102", "Ready"), unit("103", "Occupied"), unit("104", "Cleaning"), unit("105", "Dirty"), unit("106", "Maintenance")];
    const bookings = [
      { unitId: "102", status: "Confirmed", checkIn: "2026-11-17", checkOut: "2026-11-18" },
      { unitId: "101", status: "Cancelled", checkIn: "2026-11-17", checkOut: "2026-11-18" },
      { unitId: "101", status: "Confirmed", checkIn: "2026-11-18", checkOut: "2026-11-20" },
    ];
    const r = pickWalkInRooms(units, bookings, "2026-11-17");
    expect(r.ready.map((u) => u.id)).toEqual(["101"]);
    expect(r.soon.map((u) => u.id)).toEqual(["104"]);
  });
});

describe("book then check in", () => {
  it("books once, then checks in", async () => {
    const create = vi.fn().mockResolvedValue({ reservation_id: "r1" });
    const checkIn = vi.fn().mockResolvedValue({});
    const out = await bookThenCheckIn({ existingReservationId: undefined, create, checkIn });
    expect(out).toEqual({ ok: true, reservationId: "r1" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(checkIn).toHaveBeenCalledWith("r1");
  });

  it("keeps the booking when check-in fails and never books twice on retry", async () => {
    const create = vi.fn().mockResolvedValue({ reservation_id: "r1" });
    const checkIn = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({});
    let saved: string | undefined;
    const first = await bookThenCheckIn({ existingReservationId: saved, create, checkIn, onBooked: (id) => (saved = id) });
    expect(first).toMatchObject({ ok: false, stage: "checkin", reservationId: "r1" });
    expect(saved).toBe("r1");

    const retry = await bookThenCheckIn({ existingReservationId: saved, create, checkIn, onBooked: (id) => (saved = id) });
    expect(retry).toEqual({ ok: true, reservationId: "r1" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(checkIn).toHaveBeenCalledTimes(2);
  });

  it("does not check in when the booking fails", async () => {
    const checkIn = vi.fn();
    const out = await bookThenCheckIn({ existingReservationId: undefined, create: () => Promise.reject(new Error("nope")), checkIn });
    expect(out).toMatchObject({ ok: false, stage: "book" });
    expect(checkIn).not.toHaveBeenCalled();
  });

  it("recognises a room taken by someone else", () => {
    expect(isRoomTaken({ code: "HMS03" })).toBe(true);
    expect(isRoomTaken(new Error("This unit is already booked for those dates."))).toBe(true);
    expect(isRoomTaken(new Error("x"))).toBe(false);
  });
});
