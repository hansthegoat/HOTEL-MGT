import { describe, expect, it } from "vitest";
import { NOT_YET_BUILT, canVisit, landingFor, type Role } from "@/lib/operations";

const roles: Role[] = ["Owner", "Manager", "Finance/Admin", "Reception", "Housekeeping", "Maintenance"];

describe("skeleton screens are unreachable", () => {
  for (const prefix of NOT_YET_BUILT) {
    it(`denies every role ${prefix}`, () => {
      // A trailing slash means "strictly beneath", so probe a child path.
      const probes = prefix.endsWith("/") ? [`${prefix}U-003`] : [prefix, `${prefix}/x`];
      for (const role of roles) for (const path of probes) expect(canVisit(role, path)).toBe(false);
    });
  }
  it("keeps the real screens open", () => {
    expect(canVisit("Owner", "/finance/payments")).toBe(true);
    expect(canVisit("Owner", "/finance/payments/abc")).toBe(true);
    expect(canVisit("Owner", "/staff")).toBe(true);
    expect(canVisit("Owner", "/staff/invite")).toBe(true);
    expect(canVisit("Finance/Admin", "/finance/payments")).toBe(true);
    expect(landingFor("Finance/Admin")).toBe("/finance/payments");
  });
});
