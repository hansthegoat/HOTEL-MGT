import { describe, expect, it } from "vitest";
import { canSeeRates, type Role } from "@/lib/operations";

describe("canSeeRates", () => {
  it("lets Owner, Manager, Reception and Finance/Admin see rates", () => {
    for (const role of ["Owner", "Manager", "Reception", "Finance/Admin"] as Role[]) {
      expect(canSeeRates([role])).toBe(true);
    }
  });

  it("hides rates from Housekeeping and Maintenance", () => {
    expect(canSeeRates(["Housekeeping"])).toBe(false);
    expect(canSeeRates(["Maintenance"])).toBe(false);
    expect(canSeeRates(["Housekeeping", "Maintenance"])).toBe(false);
  });

  it("shows rates when any one of several roles may see them", () => {
    expect(canSeeRates(["Housekeeping", "Reception"])).toBe(true);
    expect(canSeeRates(["Maintenance", "Finance/Admin"])).toBe(true);
  });

  it("hides rates from someone with no roles", () => {
    expect(canSeeRates([])).toBe(false);
  });
});
