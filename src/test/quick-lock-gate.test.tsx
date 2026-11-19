import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getQuickLockStatus: vi.fn(),
  getSignedInAt: vi.fn(),
  unlockWithPin: vi.fn(),
  setMyPin: vi.fn(),
}));
vi.mock("@/lib/api/quick-lock", () => api);
const navigate = vi.fn(async () => {});
vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  useNavigate: () => navigate,
}));
const signOut = vi.fn(async () => {});
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), signOut: () => signOut() }));
vi.mock("@/features/account/IdleGuard", () => ({ IdleGuard: () => <p>old idle sign-out</p> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

import { QuickLock } from "@/features/account/QuickLock";
import type { Staff } from "@/lib/auth";

const staff: Staff = { id: "u1", name: "Ama Mensah", firstName: "Ama", role: "Reception", roles: ["Reception"], email: "a@x" };
const page = <p>Guest list with phone numbers</p>;
const status = (o: object) => ({ hasPin: true, triesLeft: 5, blocked: false, fullSignInDue: false, ...o });
const settle = () => act(async () => {});

describe("QuickLock", () => {
  beforeEach(() => {
    // Midday, so the 03:00 business-day start never falls inside a test
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
    window.localStorage.clear();
    window.sessionStorage.clear();
    api.getSignedInAt.mockResolvedValue(new Date(Date.now() - 2 * 3_600_000));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("reopened after more than 15 idle minutes with a PIN: the lock shows and the page is not rendered at all", async () => {
    window.localStorage.setItem("hms_last_active:u1", String(Date.now() - 20 * 60_000));
    api.getQuickLockStatus.mockResolvedValue(status({}));
    render(<QuickLock staff={staff}>{page}</QuickLock>);
    expect(screen.queryByText(/Guest list/)).toBeNull(); // not even while the database is asked
    await settle();
    expect(screen.getByRole("heading", { name: "Ama Mensah" })).toBeInTheDocument();
    expect(screen.queryByText(/Guest list/)).toBeNull();
  });

  it("recent activity: the page shows, no lock", async () => {
    window.localStorage.setItem("hms_last_active:u1", String(Date.now() - 60_000));
    api.getQuickLockStatus.mockResolvedValue(status({}));
    render(<QuickLock staff={staff}>{page}</QuickLock>);
    await settle();
    expect(screen.getByText(/Guest list/)).toBeInTheDocument();
    expect(screen.queryByText("old idle sign-out")).toBeNull();
  });

  it("database script not applied yet: the old full sign-out stays in charge", async () => {
    window.localStorage.setItem("hms_last_active:u1", String(Date.now() - 60_000));
    api.getQuickLockStatus.mockResolvedValue(null);
    render(<QuickLock staff={staff}>{page}</QuickLock>);
    await settle();
    expect(screen.getByText(/Guest list/)).toBeInTheDocument();
    expect(screen.getByText("old idle sign-out")).toBeInTheDocument();
  });

  it("no PIN yet: asks for one, and keeps the old sign-out until then", async () => {
    window.localStorage.setItem("hms_last_active:u1", String(Date.now() - 60_000));
    api.getQuickLockStatus.mockResolvedValue(status({ hasPin: false }));
    render(<QuickLock staff={staff}>{page}</QuickLock>);
    await settle();
    expect(screen.getByRole("dialog", { name: "Choose a PIN for the lock screen" })).toBeInTheDocument();
    expect(screen.getByText("old idle sign-out")).toBeInTheDocument();
  });

  it("signed in yesterday: full sign-in again", async () => {
    api.getSignedInAt.mockResolvedValue(new Date(Date.now() - 20 * 3_600_000));
    api.getQuickLockStatus.mockResolvedValue(status({}));
    render(<QuickLock staff={staff}>{page}</QuickLock>);
    await settle();
    expect(signOut).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ to: "/login", search: expect.objectContaining({ reason: "daily" }) }));
  });

  it("PIN blocked by wrong tries and no new sign-in: full sign-in again", async () => {
    window.localStorage.setItem("hms_last_active:u1", String(Date.now() - 60_000));
    api.getQuickLockStatus.mockResolvedValue(status({ blocked: true, triesLeft: 0 }));
    render(<QuickLock staff={staff}>{page}</QuickLock>);
    await settle();
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ search: expect.objectContaining({ reason: "pin" }) }));
  });
});
