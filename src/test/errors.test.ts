import { describe, expect, it } from "vitest";
import { friendlyError, NETWORK_MESSAGE, GENERIC_MESSAGE } from "@/lib/errors";
import { scrub, buildReport, initMonitoring } from "@/lib/monitoring";

describe("friendlyError", () => {
  it("maps fetch failures to the network message", () => {
    expect(friendlyError(new TypeError("Failed to fetch"))).toBe(NETWORK_MESSAGE);
    expect(friendlyError({ message: "TypeError: NetworkError when attempting to fetch resource." })).toBe(NETWORK_MESSAGE);
  });
  it("maps permission errors", () => {
    expect(friendlyError({ code: "42501", message: "permission denied for table x" })).toMatch(/not allowed/);
  });
  it("keeps database rule messages and hides raw codes otherwise", () => {
    expect(friendlyError({ code: "P0001", message: "Room is not ready" })).toBe("Room is not ready");
    expect(friendlyError({ code: "XX000", message: "internal sql detail" })).toBe(GENERIC_MESSAGE);
  });
  it("keeps authored Error messages and handles unknowns", () => {
    expect(friendlyError(new Error("Amount does not match"))).toBe("Amount does not match");
    expect(friendlyError(undefined)).toBe(GENERIC_MESSAGE);
  });
});

describe("monitoring", () => {
  it("scrubs emails and phone numbers", () => {
    const out = scrub("Guest kofi@example.com called +233 24 123 4567 about 0244123456");
    expect(out).not.toMatch(/kofi|example|4567|0244123456/);
  });
  it("builds a report without extra data", () => {
    const r = buildReport(new Error("bad for ama@x.com"));
    expect(r.message).toBe("bad for [email]");
    expect(Object.keys(r).sort()).toEqual(["at", "message", "name", "path", "release", "stack"]);
  });
  it("is a no-op with no endpoint", () => {
    expect(initMonitoring(undefined)).toBe(false);
  });
});
