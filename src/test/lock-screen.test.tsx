import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { LockScreen } from "@/features/account/LockScreen";

const press = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));
const typePin = (pin: string) => {
  for (const d of pin) press(d);
};

describe("LockScreen", () => {
  beforeEach(() => rpc.mockReset());

  it("shows the person's name and keeps the Open key off until 4 numbers are typed", () => {
    render(<LockScreen name="Ama Mensah" onUnlocked={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Ama Mensah" })).toBeInTheDocument();
    const open = screen.getByRole("button", { name: "Open" });
    typePin("258");
    expect(open).toBeDisabled();
    press("4");
    expect(open).toBeEnabled();
  });

  it("checks the PIN on the server and opens on the right one", async () => {
    rpc.mockResolvedValueOnce({ data: { ok: true, tries_left: 5, reason: null }, error: null });
    const onUnlocked = vi.fn();
    render(<LockScreen name="Ama" onUnlocked={onUnlocked} onSignOut={vi.fn()} />);
    typePin("2580");
    await act(async () => press("Open"));
    expect(rpc).toHaveBeenCalledWith("unlock_with_pin", { p_pin: "2580" });
    expect(onUnlocked).toHaveBeenCalled();
  });

  it("wrong PIN: says how many tries are left and clears the dots; the fifth signs out", async () => {
    rpc
      .mockResolvedValueOnce({ data: { ok: false, tries_left: 1, reason: "wrong" }, error: null })
      .mockResolvedValueOnce({ data: { ok: false, tries_left: 0, reason: "too_many" }, error: null });
    const onSignOut = vi.fn();
    render(<LockScreen name="Ama" onUnlocked={vi.fn()} onSignOut={onSignOut} />);
    typePin("1111");
    await act(async () => press("Open"));
    expect(screen.getByRole("alert")).toHaveTextContent("One try left");
    expect(screen.getByRole("img", { name: /0 numbers typed/ })).toBeInTheDocument();
    typePin("2222");
    await act(async () => press("Open"));
    expect(onSignOut).toHaveBeenCalledWith("pin");
  });

  it("no internet: says so and counts nothing", async () => {
    rpc.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const onSignOut = vi.fn();
    render(<LockScreen name="Ama" onUnlocked={vi.fn()} onSignOut={onSignOut} />);
    typePin("2580");
    await act(async () => press("Open"));
    expect(screen.getByRole("alert")).toHaveTextContent(/No internet|Couldn't reach/);
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it("Not you? signs out; Forgot your PIN? signs out to choose a new one", () => {
    const onSignOut = vi.fn();
    render(<LockScreen name="Ama" onUnlocked={vi.fn()} onSignOut={onSignOut} />);
    press("Not you? Sign out");
    expect(onSignOut).toHaveBeenLastCalledWith(null);
    press("Forgot your PIN?");
    expect(onSignOut).toHaveBeenLastCalledWith("forgot", { forgot: true });
  });

  it("number keys on a keyboard work too", () => {
    render(<LockScreen name="Ama" onUnlocked={vi.fn()} onSignOut={vi.fn()} />);
    for (const k of "2580") fireEvent.keyDown(window, { key: k });
    expect(screen.getByRole("img", { name: /4 numbers typed/ })).toBeInTheDocument();
  });
});
