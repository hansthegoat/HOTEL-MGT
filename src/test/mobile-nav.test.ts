import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { groupedNav, mobileTabsFor, staffNavFor } from "@/components/layout/nav";
import { canVisitAny } from "@/lib/operations";

const titles = (items: { title: string }[]) => items.map((i) => i.title);

describe("phone bottom tabs", () => {
  it("owner and manager: Overview, Today, Money", () => {
    expect(titles(mobileTabsFor("Owner", ["Owner"]))).toEqual(["Overview", "Today", "Money"]);
    expect(titles(mobileTabsFor("Manager", ["Manager", "Reception"]))).toEqual(["Overview", "Today", "Money"]);
  });
  it("reception: Today, Bookings, Calendar, and may open the calendar", () => {
    expect(titles(mobileTabsFor("Reception", ["Reception"]))).toEqual(["Today", "Bookings", "Calendar"]);
    expect(canVisitAny(["Reception"], "/calendar")).toBe(true);
  });
  it("housekeeping and maintenance keep their own", () => {
    expect(titles(mobileTabsFor("Housekeeping", ["Housekeeping"]))).toEqual(["My rooms", "Rooms", "Report a fault"]);
    expect(titles(mobileTabsFor("Maintenance", ["Maintenance"]))).toEqual(["Issues", "Rooms", "My jobs"]);
  });
  it("every tab is a page the person may open", () => {
    for (const role of ["Owner", "Manager", "Finance/Admin", "Reception", "Housekeeping", "Maintenance"] as const) {
      for (const t of mobileTabsFor(role, [role])) expect(canVisitAny([role], t.to.split("?")[0]!), `${role} ${t.to}`).toBe(true);
    }
  });
  it("never more than three tabs (plus More)", () => {
    for (const role of ["Owner", "Manager", "Finance/Admin", "Reception", "Housekeeping", "Maintenance"] as const)
      expect(mobileTabsFor(role, [role]).length).toBeLessThanOrEqual(3);
  });
});

describe("menu groups", () => {
  it("groups the owner's menu like the sidebar", () => {
    const labels = groupedNav(staffNavFor("Owner", ["Owner"])).map((g) => g.label);
    expect(labels.slice(0, 4)).toEqual(["Front desk", "Rooms", "Money", "Team"]);
  });
  it("front-line staff see one plain list", () => {
    const groups = groupedNav(staffNavFor("Housekeeping", ["Housekeeping"]));
    expect(groups).toHaveLength(1);
    expect(groups[0]!.label).toBe("");
  });
});
