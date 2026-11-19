import { describe, expect, it } from "vitest";
import {
  checkPrice, cleanPhones, draftFromInn, groupRoomPrices, innArgs, innChanges, innFromRow, priceReadback, priceWord,
  timeFromDb, validateInn, type InnDetails,
} from "@/features/settings/settings-logic";
import { roleChangeReadback, rolesWords, whyCannotChangeRoles, whyCannotRemove } from "@/features/staff/staff-logic";
import { canVisit, isNotYetBuilt } from "@/lib/operations";
import { describeAudit } from "@/features/audit/describe";
import type { TeamMember } from "@/lib/api/staff";

const inn: InnDetails = {
  id: "p1",
  name: "Megalos Charis Inn",
  descriptor: "Apartment and rooms for short stay and walk-ins",
  phones: ["0543471797"],
  email: "",
  address: "",
  checkIn: "14:00",
  checkOut: "11:00",
};

describe("inn details", () => {
  it("reads a properties row, tolerating missing columns", () => {
    expect(innFromRow({ id: "p1", name: "Serene Court" })).toEqual({
      id: "p1", name: "Serene Court", descriptor: "", phones: [], email: "", address: "", checkIn: "", checkOut: "",
    });
    expect(innFromRow({ id: "p1", name: "X", phones: ["1", ""], check_in_time: "14:00:00", check_out_time: "11:30:00" }))
      .toMatchObject({ phones: ["1"], checkIn: "14:00", checkOut: "11:30" });
    expect(timeFromDb(null)).toBe("");
  });

  it("always shows four phone boxes", () => {
    expect(draftFromInn(inn).phones).toEqual(["0543471797", "", "", ""]);
  });

  it("cleans phones: trimmed, no blanks, no repeats", () => {
    expect(cleanPhones([" 0543471797 ", "", "0543471797", "0506737743"])).toEqual(["0543471797", "0506737743"]);
  });

  it("checks the fields like the database does", () => {
    const d = draftFromInn(inn);
    expect(validateInn(d)).toEqual({});
    expect(validateInn({ ...d, name: "  " }).name).toBeTruthy();
    expect(validateInn({ ...d, phones: ["12ab", "", "", ""] }).phones).toContain("12ab");
    expect(validateInn({ ...d, phones: ["+233 54 347 1797", "", "", ""] }).phones).toBeUndefined();
    expect(validateInn({ ...d, email: "nope" }).email).toBeTruthy();
    expect(validateInn({ ...d, checkOut: "" }).times).toBe("Give both times, or neither");
    expect(validateInn({ ...d, checkIn: "", checkOut: "" }).times).toBeUndefined();
  });

  it("sends trimmed values and nulls for blanks", () => {
    expect(innArgs({ ...draftFromInn(inn), email: " Hello@Inn.COM ", address: " ", checkIn: "", checkOut: "" })).toEqual({
      p_name: "Megalos Charis Inn",
      p_descriptor: "Apartment and rooms for short stay and walk-ins",
      p_phones: ["0543471797"],
      p_email: "hello@inn.com",
      p_address: null,
      p_check_in: null,
      p_check_out: null,
    });
  });

  it("reads back only what changed", () => {
    expect(innChanges(inn, draftFromInn(inn))).toEqual([]);
    const d = { ...draftFromInn(inn), phones: ["0543471797", "0506737743", "", ""], checkOut: "12:00" };
    expect(innChanges(inn, d)).toEqual([
      { label: "Phone numbers", from: "0543471797", to: "0543471797, 0506737743" },
      { label: "Check-out by", from: "11:00", to: "12:00" },
    ]);
  });
});

describe("room prices", () => {
  const rooms = [
    { name: "Room 10", type: "Deluxe Room", rate: 160, active: true },
    { name: "Room 2", type: "Deluxe Room ", rate: 160, active: true },
    { name: "Room 3", type: "Standard Room", rate: 100, active: true },
    { name: "Room 4", type: "Standard Room", rate: 120, active: true },
    { name: "Old 9", type: "Deluxe Room", rate: 90, active: false },
  ];

  it("groups rooms in use by kind, cheapest first, retired rooms left out", () => {
    expect(groupRoomPrices(rooms)).toEqual([
      { type: "Standard Room", rooms: ["Room 3", "Room 4"], min: 100, max: 120 },
      { type: "Deluxe Room", rooms: ["Room 2", "Room 10"], min: 160, max: 160 },
    ]);
  });

  it("words a price or a range", () => {
    expect(priceWord({ min: 160, max: 160 })).toBe("GH₵ 160");
    expect(priceWord({ min: 100, max: 120 })).toBe("GH₵ 100 to GH₵ 120");
    expect(priceWord({ min: null, max: null })).toBe("Not set");
  });

  it("reads the change back before saving", () => {
    const [standard, deluxe] = groupRoomPrices(rooms);
    expect(priceReadback(deluxe!, 180)).toBe("Change Deluxe Room from GH₵ 160 to GH₵ 180 a night, from tonight (2 rooms).");
    expect(priceReadback(standard!, 110)).toBe(
      "Change Standard Room (now GH₵ 100 to GH₵ 120) to GH₵ 110 a night, from tonight (2 rooms).",
    );
    expect(priceReadback(deluxe!, 160)).toBeNull();
    expect(priceReadback(deluxe!, null)).toBeNull();
  });

  it("checks the typed price", () => {
    expect(checkPrice("GH₵ 1,250")).toEqual({ rate: 1250 });
    expect(checkPrice("180.50")).toEqual({ rate: 180.5 });
    expect(checkPrice("")).toHaveProperty("error");
    expect(checkPrice("0")).toHaveProperty("error");
    expect(checkPrice("180.555")).toHaveProperty("error");
    expect(checkPrice("abc")).toHaveProperty("error");
    expect(checkPrice("100001")).toHaveProperty("error");
  });
});

type M = Pick<TeamMember, "id" | "roles" | "status">;
const owner: M = { id: "o1", roles: ["owner"], status: "active" };
const owner2: M = { id: "o2", roles: ["owner", "manager"], status: "active" };
const removedOwner: M = { id: "o3", roles: ["owner"], status: "removed" };
const ama: M = { id: "a1", roles: ["reception"], status: "active" };

describe("staff changes", () => {
  it("words roles plainly", () => {
    expect(rolesWords(["reception"])).toBe("Reception");
    expect(rolesWords(["reception", "manager"])).toBe("Reception and Manager");
    expect(rolesWords(["reception", "finance", "manager"])).toBe("Reception, Finance and Manager");
  });

  it("reads a roles change back, or nothing when it is the same", () => {
    expect(roleChangeReadback("Ama", ["reception"], ["reception", "manager"])).toBe(
      "Change Ama from Reception to Reception and Manager.",
    );
    expect(roleChangeReadback("Ama", ["manager", "reception"], ["reception", "manager"])).toBeNull();
    expect(roleChangeReadback("Ama", ["reception"], [])).toBeNull();
  });

  it("never lets you drop your own Owner role or leave no owner", () => {
    expect(whyCannotChangeRoles(owner, ["manager"], "o1", [owner, owner2])).toContain("yourself");
    expect(whyCannotChangeRoles(owner2, ["manager"], "o1", [owner, owner2])).toBeNull();
    // a removed owner does not count as another owner
    expect(whyCannotChangeRoles(owner2, ["manager"], "x", [owner2, removedOwner])).toContain("at least one owner");
    expect(whyCannotChangeRoles(ama, [], "o1", [owner, ama])).toBe("Choose at least one role.");
    expect(whyCannotChangeRoles(ama, ["reception", "manager"], "o1", [owner, ama])).toBeNull();
  });

  it("never lets you remove yourself or the last owner", () => {
    expect(whyCannotRemove(owner, "o1", [owner, owner2])).toContain("your own");
    expect(whyCannotRemove(owner2, "o1", [owner, owner2])).toBeNull();
    expect(whyCannotRemove(owner2, "x", [owner2, removedOwner])).toContain("at least one owner");
    expect(whyCannotRemove(ama, "o1", [owner, ama])).toBeNull();
  });

  it("describes the new staff audit entries", () => {
    const row = (event: string) => ({ action: "update" as const, table: "staff_admin", oldData: null, newData: { event, full_name: "Ama Mensah" } });
    expect(describeAudit(row("invite_resent"))).toBe("Sent Ama's invitation again");
    expect(describeAudit(row("two_step_reset"))).toBe("Reset Ama's two-step sign-in");
  });
});

describe("settings and staff screens are built", () => {
  it("are no longer placeholders", () => {
    for (const p of ["/settings", "/staff", "/staff/abc", "/staff/invite"]) expect(isNotYetBuilt(p)).toBe(false);
  });
  it("are for the owner and managers only", () => {
    for (const p of ["/settings", "/staff", "/staff/abc"]) {
      expect(canVisit("Owner", p)).toBe(true);
      expect(canVisit("Manager", p)).toBe(true);
      for (const role of ["Finance/Admin", "Reception", "Housekeeping", "Maintenance"] as const) expect(canVisit(role, p)).toBe(false);
    }
  });
});
