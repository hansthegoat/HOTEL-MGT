import { describe, expect, it } from "vitest";
import { daysLatePhrase, latePhrase, timeAgo } from "@/features/attention/time-words";
import { buildAttentionItems } from "@/features/attention/build";
import type { AttentionInputs } from "@/lib/api/attention";

const now = new Date("2026-11-18T14:00:00Z");
const ago = (mins: number) => new Date(now.getTime() - mins * 60000);

describe("latePhrase", () => {
  it("says hours, then days, with the right plural", () => {
    expect(latePhrase(ago(20), now)).toBe("less than an hour late");
    expect(latePhrase(ago(60), now)).toBe("1 hour late");
    expect(latePhrase(ago(180), now)).toBe("3 hours late");
    expect(latePhrase(ago(24 * 60), now)).toBe("1 day late");
    expect(latePhrase(ago(3 * 24 * 60 + 5), now)).toBe("3 days late");
  });
  it("never calls something late before it is due", () => {
    expect(latePhrase(ago(-90), now)).toBe("not late yet");
  });
});

describe("daysLatePhrase", () => {
  it("counts calendar days and is never under one day", () => {
    expect(daysLatePhrase("2026-11-17", "2026-11-18")).toBe("1 day late");
    expect(daysLatePhrase("2026-11-15", "2026-11-18")).toBe("3 days late");
    expect(daysLatePhrase("2026-11-18", "2026-11-18")).toBe("1 day late");
  });
});

describe("timeAgo", () => {
  it("uses one plain phrase, without 'about'", () => {
    expect(timeAgo(ago(0), now)).toBe("just now");
    expect(timeAgo(ago(1), now)).toBe("1 minute ago");
    expect(timeAgo(ago(45), now)).toBe("45 minutes ago");
    expect(timeAgo(ago(6 * 60 + 10), now)).toBe("6 hours ago");
    expect(timeAgo(ago(2 * 24 * 60), now)).toBe("2 days ago");
  });
  it("shows the date for older times and for times still to come", () => {
    expect(timeAgo(new Date("2026-11-01T09:00:00Z"), now)).toBe("Sun 1 Nov");
    expect(timeAgo(new Date("2026-11-21T09:00:00Z"), now)).toBe("Sat 21 Nov");
  });
});

describe("overstay and missed-arrival rows", () => {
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
  it("keeps the guest, room and due date in the sentence and says the lateness once", () => {
    const [row] = buildAttentionItems({
      ...base,
      stays: [{ id: "r1", guest: "Esi Owusu", room: "Room 3", status: "checked_in", checkIn: "2026-11-14", checkOut: "2026-11-17" }],
    });
    expect(row!.sentence).toBe("Esi Owusu in Room 3 was due to leave Tue 17 Nov and is still in.");
    expect(row!.sentence).not.toMatch(/ago/);
    expect(row!.when).toBe("1 day late");
    expect(row!.urgent).toBe(true);
  });
  it("says how late a missed arrival is", () => {
    const [row] = buildAttentionItems({
      ...base,
      stays: [{ id: "r2", guest: "Yaw", room: "Room 1", status: "confirmed", checkIn: "2026-11-15", checkOut: "2026-11-20" }],
    });
    expect(row!.sentence).toBe("Yaw was due Sun 15 Nov for Room 1 and has not checked in.");
    expect(row!.when).toBe("3 days late");
  });
});
