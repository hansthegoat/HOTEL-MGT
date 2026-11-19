import { describe, expect, it } from "vitest";
import {
  IDLE_LOCK_MS,
  PIN_TRIES,
  businessDayStart,
  fullSignInDue,
  idleMode,
  nextLockStep,
  pinProblem,
  readLastActive,
  readPinAnswer,
  readStatus,
  shouldLock,
  signedInAtFromMethods,
  signedOutMessage,
  writeLastActive,
  wrongPinMessage,
} from "@/features/account/quick-lock";

const at = (iso: string) => new Date(iso);

describe("once-a-day rule (same cases as the database dry run)", () => {
  it.each([
    ["2026-11-19T08:00Z", "2026-11-19T20:00Z", false, "12 hours, same day"],
    ["2026-11-19T08:00Z", "2026-11-20T01:00Z", true, "17 hours"],
    ["2026-11-19T22:00Z", "2026-11-20T02:59Z", false, "before 03:00"],
    ["2026-11-19T22:00Z", "2026-11-20T03:00Z", true, "the business day started at 03:00"],
    ["2026-11-20T03:00Z", "2026-11-20T03:01Z", false, "signed in at 03:00 exactly"],
    ["2026-11-20T02:59Z", "2026-11-20T03:00Z", true, "one minute before 03:00 counts as yesterday"],
    ["2026-11-19T04:00Z", "2026-11-19T20:00Z", false, "exactly 16 hours"],
    ["2026-11-19T04:00Z", "2026-11-19T20:01Z", true, "just over 16 hours"],
  ])("signed in %s, now %s -> due %s (%s)", (signed, now, due) => {
    expect(fullSignInDue(at(signed), at(now))).toBe(due);
  });
  it("an unknown sign-in time is due", () => {
    expect(fullSignInDue(null, at("2026-11-20T10:00Z"))).toBe(true);
    expect(fullSignInDue(new Date(NaN), at("2026-11-20T10:00Z"))).toBe(true);
  });
  it("business day starts at 03:00 Ghana time (UTC)", () => {
    expect(businessDayStart(at("2026-11-20T02:59Z")).toISOString()).toBe("2026-11-19T03:00:00.000Z");
    expect(businessDayStart(at("2026-11-20T03:00Z")).toISOString()).toBe("2026-11-20T03:00:00.000Z");
    expect(businessDayStart(at("2026-12-01T01:00Z")).toISOString()).toBe("2026-11-30T03:00:00.000Z");
  });
});

describe("sign-in time from the session", () => {
  it("takes the latest password or phone-code time, ignoring refreshes and junk", () => {
    const d = signedInAtFromMethods([
      { method: "password", timestamp: 1_700_000_000 },
      { method: "totp", timestamp: 1_700_000_060 },
      { method: "token_refresh", timestamp: 1_800_000_000 },
      "password",
      null,
      { method: "password", timestamp: "soon" },
    ]);
    expect(d?.getTime()).toBe(1_700_000_060_000);
  });
  it("is null when nothing counts", () => {
    expect(signedInAtFromMethods([])).toBeNull();
    expect(signedInAtFromMethods(undefined)).toBeNull();
    expect(signedInAtFromMethods(["password"])).toBeNull();
  });
});

describe("lock timing", () => {
  const now = Date.UTC(2026, 10, 19, 12, 0);
  it("locks after 15 minutes with no activity, not before", () => {
    expect(IDLE_LOCK_MS).toBe(15 * 60_000);
    expect(shouldLock(now - IDLE_LOCK_MS + 1000, null, now)).toBe(false);
    expect(shouldLock(now - IDLE_LOCK_MS, null, now)).toBe(true);
  });
  it("a fresh sign-in counts as activity, so it never opens straight onto the lock", () => {
    expect(shouldLock(now - 3 * 3_600_000, new Date(now - 60_000), now)).toBe(false);
  });
  it("an old sign-in with no saved activity locks on reopen", () => {
    expect(shouldLock(null, new Date(now - 3_600_000), now)).toBe(true);
  });
  it("nothing known at all: lock", () => {
    expect(shouldLock(null, null, now)).toBe(true);
  });
});

describe("last activity in storage", () => {
  it("round-trips per person", () => {
    const store = new Map<string, string>();
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    writeLastActive("a", 123, s);
    expect(readLastActive("a", s)).toBe(123);
    expect(readLastActive("b", s)).toBeNull();
  });
  it("blocked or broken storage reads as unknown (which locks) and never throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    };
    expect(readLastActive("a", broken)).toBeNull();
    expect(() => writeLastActive("a", 1, broken)).not.toThrow();
    expect(readLastActive("a", { getItem: () => "garbage" })).toBeNull();
    expect(readLastActive("a", null)).toBeNull();
  });
});

describe("PIN rules (same as the database)", () => {
  it.each(["2580", "258046", "13579", "1029"])("accepts %s", (pin) => expect(pinProblem(pin)).toBeNull());
  it.each([
    ["123", "4 to 6"],
    ["1234567", "4 to 6"],
    ["12a4", "numbers only"],
    ["0000", "Too easy"],
    ["1234", "Too easy"],
    ["456789", "Too easy"],
    ["9876", "Too easy"],
  ])("refuses %s", (pin, words) => expect(pinProblem(pin)).toContain(words));
});

describe("unlock answers and what the lock screen does", () => {
  it("right PIN opens", () => {
    expect(nextLockStep(readPinAnswer({ ok: true, tries_left: 5, reason: null }))).toEqual({ kind: "open" });
  });
  it("counts down the tries in plain words", () => {
    const steps = [4, 3, 2, 1].map((n) => nextLockStep(readPinAnswer({ ok: false, tries_left: n, reason: "wrong" })));
    expect(steps.map((s) => (s.kind === "wrong" ? s.message : s.kind))).toEqual([
      "Wrong PIN. 4 tries left.",
      "Wrong PIN. 3 tries left.",
      "Wrong PIN. 2 tries left.",
      "Wrong PIN. One try left, then you must sign in with your password.",
    ]);
  });
  it("the fifth wrong PIN signs out completely", () => {
    expect(nextLockStep(readPinAnswer({ ok: false, tries_left: 0, reason: "too_many" }))).toEqual({ kind: "sign_out", why: "pin" });
    // Even if the server forgot the reason, no tries left means out
    expect(nextLockStep(readPinAnswer({ ok: false, tries_left: 0, reason: "wrong" }))).toEqual({ kind: "sign_out", why: "pin" });
  });
  it("once-a-day or no PIN: sign in fully", () => {
    expect(nextLockStep(readPinAnswer({ ok: false, tries_left: 5, reason: "sign_in_again" }))).toEqual({ kind: "sign_out", why: "daily" });
    expect(nextLockStep(readPinAnswer({ ok: false, tries_left: 5, reason: "no_pin" }))).toEqual({ kind: "sign_out", why: "daily" });
  });
  it("an answer it cannot read is treated as sign in again (the safe side)", () => {
    expect(readPinAnswer(null)).toEqual({ ok: false, triesLeft: 0, reason: "sign_in_again" });
    expect(readPinAnswer({ ok: "yes" }).ok).toBe(false);
    expect(readPinAnswer({ ok: false, tries_left: 99, reason: "wrong" }).triesLeft).toBe(PIN_TRIES);
  });
  it("wrong PIN words", () => {
    expect(wrongPinMessage(2)).toBe("Wrong PIN. 2 tries left.");
  });
});

describe("idle mode: lock, or the old sign-out as the safe fallback", () => {
  it("database script not applied (or unreachable): old full sign-out", () => {
    expect(idleMode(null)).toBe("sign_out");
  });
  it("no PIN chosen: old full sign-out", () => {
    expect(idleMode(readStatus({ has_pin: false, tries_left: 5, blocked: false, full_sign_in_due: false }))).toBe("sign_out");
  });
  it("has a PIN: lock", () => {
    expect(idleMode(readStatus({ has_pin: true, tries_left: 5, blocked: false, full_sign_in_due: false }))).toBe("lock");
  });
  it("blocked by wrong PINs, or the daily sign-in is due: sign in fully now", () => {
    expect(idleMode(readStatus({ has_pin: true, tries_left: 0, blocked: true, full_sign_in_due: false }))).toBe("full_sign_in");
    expect(idleMode(readStatus({ has_pin: true, tries_left: 5, blocked: false, full_sign_in_due: true }))).toBe("full_sign_in");
  });
  it("a status with missing parts errs on the safe side", () => {
    expect(idleMode(readStatus({ has_pin: true }))).toBe("full_sign_in");
  });
});

describe("sign-in page reasons", () => {
  it("say what happened in plain words", () => {
    expect(signedOutMessage("idle")).toContain("15 minutes");
    expect(signedOutMessage("pin")).toContain("Too many wrong PINs");
    expect(signedOutMessage("daily")).toContain("once a day");
    expect(signedOutMessage("forgot")).toContain("new PIN");
  });
});
