import { describe, expect, it } from "vitest";
import { accessDecision, rolesPhrase } from "@/components/system/access";

describe("access decision", () => {
  it("lets a role open what canVisit allows", () => {
    expect(accessDecision(["Reception"], "/front-desk")).toBe("allow");
    expect(accessDecision(["Reception"], "/access-denied")).toBe("allow");
  });
  it("sends a blocked real page to access-denied", () => {
    expect(accessDecision(["Housekeeping"], "/guests")).toBe("denied");
    expect(accessDecision(["Reception"], "/night-audit")).toBe("denied");
  });
  it("shows the placeholder for pages that are planned but not built", () => {
    expect(accessDecision(["Manager"], "/finance/invoices")).toBe("not-built");
    expect(accessDecision(["Housekeeping"], "/finance/invoices")).toBe("not-built");
  });
  it("allows a person who holds one allowed role among several", () => {
    expect(accessDecision(["Housekeeping", "Manager"], "/guests")).toBe("allow");
  });
  it("names who the page is for", () => {
    expect(rolesPhrase("/night-audit")).toBe("owners and managers");
    expect(rolesPhrase("/attention")).toBe("owners, managers and finance staff");
    expect(rolesPhrase(undefined)).toBe("");
  });
});
