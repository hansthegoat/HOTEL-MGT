import { describe, expect, it } from "vitest";
import {
  canOverrideNoId,
  canSeeGuestIds,
  emptyIdDraft,
  maskIdNumber,
  normaliseIdNumber,
  resolveCheckInId,
  GHANA_CARD_HINT,
} from "@/features/guest-id/id-rules";
import { registerRange } from "@/features/guest-id/register";
import { canVisit } from "@/lib/operations";

describe("Ghana Card numbers", () => {
  it.each(["GHA-123456789-0", "gha123456789-0", " GHA 123456789 0 ", "GHA-1234567890", "1234567890"])("accepts %j", (raw) => {
    expect(normaliseIdNumber("ghana_card", raw)).toEqual({ ok: true, value: "GHA-123456789-0" });
  });

  it.each(["", "GHA-12345678-0", "GHA-1234567890-1", "GHB-123456789-0", "GHA-12345678X-0"])("refuses %j with the friendly hint", (raw) => {
    expect(normaliseIdNumber("ghana_card", raw)).toEqual({ ok: false, message: GHANA_CARD_HINT });
  });
});

describe("other ID numbers", () => {
  it("keeps them as printed, in capitals, with spaces tidied", () => {
    expect(normaliseIdNumber("passport", " g1234567 ")).toEqual({ ok: true, value: "G1234567" });
    expect(normaliseIdNumber("drivers_licence", "abc  123/45")).toEqual({ ok: true, value: "ABC 123/45" });
  });
  it("refuses too short, too long or odd characters", () => {
    expect(normaliseIdNumber("voter_id", "12").ok).toBe(false);
    expect(normaliseIdNumber("other", "X".repeat(31)).ok).toBe(false);
    expect(normaliseIdNumber("passport", "G123#567").ok).toBe(false);
  });
});

describe("masking", () => {
  it("shows the last two digits and the check digit of a Ghana Card", () => {
    expect(maskIdNumber("ghana_card", "GHA-123456712-3")).toBe("GHA-•••••••12-3");
  });
  it("keeps the last three characters of anything else", () => {
    expect(maskIdNumber("passport", "G1234567")).toBe("•••••567");
    expect(maskIdNumber("other", "AB12")).toBe("•••2");
    expect(maskIdNumber("other", "")).toBe("");
  });
  it("never shows the full Ghana Card number", () => {
    expect(maskIdNumber("ghana_card", "GHA-987654321-0")).not.toContain("9876543");
  });
});

describe("who sees IDs", () => {
  it("owner, manager and reception only", () => {
    expect(canSeeGuestIds(["Reception"])).toBe(true);
    expect(canSeeGuestIds(["Manager"])).toBe(true);
    expect(canSeeGuestIds(["Housekeeping"])).toBe(false);
    expect(canSeeGuestIds(["Maintenance"])).toBe(false);
    expect(canSeeGuestIds(["Finance/Admin"])).toBe(false);
    expect(canSeeGuestIds(["Housekeeping", "Reception"])).toBe(true);
  });
  it("only owner and manager may check in without an ID", () => {
    expect(canOverrideNoId(["Reception"])).toBe(false);
    expect(canOverrideNoId(["Owner"])).toBe(true);
  });
  it("only owner and manager open the register", () => {
    expect(canVisit("Owner", "/guest-register")).toBe(true);
    expect(canVisit("Manager", "/guest-register")).toBe(true);
    expect(canVisit("Reception", "/guest-register")).toBe(false);
    expect(canVisit("Finance/Admin", "/guest-register")).toBe(false);
    expect(canVisit("Housekeeping", "/guest-register")).toBe(false);
  });
});

describe("resolveCheckInId", () => {
  const draft = { ...emptyIdDraft(), number: "gha 123456789 0" };
  it("sends a typed ID tidied, Ghanaian by default", () => {
    expect(resolveCheckInId({ useOnFile: false, draft, noId: false, reason: "", canOverride: false, phone: "+233241234567" })).toEqual({
      ok: true,
      value: { kind: "new", type: "ghana_card", number: "GHA-123456789-0", nationality: "Ghanaian", phone: "+233241234567", address: undefined },
    });
  });
  it("uses the ID on file without typing", () => {
    expect(resolveCheckInId({ useOnFile: true, draft: emptyIdDraft(), noId: false, reason: "", canOverride: false })).toEqual({
      ok: true,
      value: { kind: "on_file", phone: undefined },
    });
  });
  it("refuses a missing number", () => {
    expect(resolveCheckInId({ useOnFile: false, draft: emptyIdDraft(), noId: false, reason: "", canOverride: true })).toEqual({
      ok: false,
      message: "Type the ID number.",
    });
  });
  it("lets only a manager check in without an ID, with a reason", () => {
    expect(resolveCheckInId({ useOnFile: false, draft: emptyIdDraft(), noId: true, reason: "Passport at embassy", canOverride: false }).ok).toBe(false);
    expect(resolveCheckInId({ useOnFile: false, draft: emptyIdDraft(), noId: true, reason: "no", canOverride: true }).ok).toBe(false);
    expect(resolveCheckInId({ useOnFile: false, draft: emptyIdDraft(), noId: true, reason: " Passport at embassy ", canOverride: true })).toEqual({
      ok: true,
      value: { kind: "none", reason: "Passport at embassy" },
    });
  });
  it("needs a nationality", () => {
    expect(resolveCheckInId({ useOnFile: false, draft: { ...draft, nationality: " " }, noId: false, reason: "", canOverride: false }).ok).toBe(false);
  });
});

describe("register date range", () => {
  it("accepts a range in order", () => expect(registerRange("2026-11-01", "2026-11-18")).toEqual({ ok: true, from: "2026-11-01", to: "2026-11-18" }));
  it("refuses an end before the start", () => expect(registerRange("2026-11-18", "2026-11-01").ok).toBe(false));
  it("refuses more than a year", () => expect(registerRange("2025-01-01", "2026-11-18").ok).toBe(false));
  it("refuses empty dates", () => expect(registerRange("", "2026-11-18").ok).toBe(false));
});
