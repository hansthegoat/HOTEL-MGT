import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountRemovedError, SIGN_IN_MESSAGES, signInErrorMessage } from "@/features/auth/auth-errors";
import { postSignInPath, redirectSearch, safeInternalPath } from "@/features/auth/redirect";
import { passwordRules } from "@/features/auth/password-rules";
import { createIdleTimer } from "@/hooks/use-idle-signout";

describe("signInErrorMessage", () => {
  it("never tells a wrong email from a wrong password", () => {
    const a = signInErrorMessage({ status: 400, code: "invalid_credentials", message: "Invalid login credentials" });
    const b = signInErrorMessage({ status: 400, code: "email_not_confirmed", message: "Email not confirmed" });
    const c = signInErrorMessage({ code: "user_not_found" });
    expect(a).toBe(SIGN_IN_MESSAGES.wrong);
    expect(b).toBe(a);
    expect(c).toBe(a);
  });
  it("maps rate limits, offline, removed and unknown", () => {
    expect(signInErrorMessage({ status: 429 })).toBe("Too many tries. Wait a minute and try again.");
    expect(signInErrorMessage({ code: "over_request_rate_limit" })).toBe(SIGN_IN_MESSAGES.tooMany);
    expect(signInErrorMessage(new TypeError("Failed to fetch"))).toBe(SIGN_IN_MESSAGES.offline);
    expect(signInErrorMessage({ code: "user_banned" })).toBe(SIGN_IN_MESSAGES.removed);
    expect(signInErrorMessage(new AccountRemovedError())).toBe(SIGN_IN_MESSAGES.removed);
    expect(signInErrorMessage({ code: "weird", message: "stack trace" })).toBe(SIGN_IN_MESSAGES.generic);
    expect(signInErrorMessage(undefined)).toBe(SIGN_IN_MESSAGES.generic);
  });
});

describe("password rules", () => {
  it("checks length, number and letter", () => {
    expect(passwordRules("abc").map((r) => r.ok)).toEqual([false, false, true]);
    expect(passwordRules("abcdefghi1").every((r) => r.ok)).toBe(true);
  });
});

describe("redirect safety", () => {
  it("accepts same-site paths and keeps the query", () => {
    expect(safeInternalPath("/reservations?tab=today")).toBe("/reservations?tab=today");
  });
  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "evil.com", "", "/login", "/two-step", "/a\nb", 5, null])(
    "rejects %s",
    (raw) => expect(safeInternalPath(raw)).toBeNull(),
  );
  it("returns to the page if the role can visit it, else the landing page", () => {
    const reception = { role: "Reception" as const, roles: ["Reception" as const] };
    expect(postSignInPath("/reservations/abc", reception)).toBe("/reservations/abc");
    expect(postSignInPath("/settings/rates", reception)).toBe("/front-desk");
    expect(postSignInPath("/staff", reception)).toBe("/front-desk");
    expect(postSignInPath("https://evil.com", reception)).toBe("/front-desk");
    expect(postSignInPath("/account", reception)).toBe("/account");
    expect(postSignInPath(undefined, reception)).toBe("/front-desk");
  });
  it("only remembers pages worth returning to", () => {
    expect(redirectSearch("/", "")).toEqual({});
    expect(redirectSearch("/units", "?x=1")).toEqual({ redirect: "/units?x=1" });
  });
});

describe("idle timer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const make = () => {
    const o = { onWarn: vi.fn(), onTick: vi.fn(), onResume: vi.fn(), onExpire: vi.fn() };
    const t = createIdleTimer({ idleMs: 10 * 60_000, warnMs: 60_000, ...o });
    return { t, ...o };
  };

  it("warns after the idle time and signs out one minute later", () => {
    const { onWarn, onTick, onExpire } = make();
    vi.advanceTimersByTime(10 * 60_000 - 1);
    expect(onWarn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onWarn).toHaveBeenCalledWith(60);
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenLastCalledWith(59);
    vi.advanceTimersByTime(59_000);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
  it("activity restarts the clock", () => {
    const { t, onWarn } = make();
    vi.advanceTimersByTime(9 * 60_000);
    expect(t.activity()).toBe(true);
    vi.advanceTimersByTime(9 * 60_000);
    expect(onWarn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(onWarn).toHaveBeenCalledTimes(1);
  });
  it("mouse movement does not dismiss the warning, but 'I'm still here' does", () => {
    const { t, onResume, onExpire } = make();
    vi.advanceTimersByTime(10 * 60_000 + 5000);
    expect(t.activity()).toBe(false);
    t.stay();
    expect(onResume).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10 * 60_000 - 1);
    expect(onExpire).not.toHaveBeenCalled();
  });
  it("a sleeping tab expires on wake-up", () => {
    const { t, onExpire } = make();
    vi.setSystemTime(Date.now() + 3 * 60 * 60_000);
    t.check();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
  it("does nothing after stop", () => {
    const { t, onWarn } = make();
    t.stop();
    vi.advanceTimersByTime(60 * 60_000);
    expect(onWarn).not.toHaveBeenCalled();
  });
});
