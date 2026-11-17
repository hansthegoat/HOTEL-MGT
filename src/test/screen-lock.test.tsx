import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PinPad } from "@/features/screen-lock/PinPad";
import { isMissingFunction } from "@/lib/api/screen-lock";
import {
  applyPinKey,
  canSubmitPin,
  IDLE_MS,
  pinKeyFromEvent,
  readLocked,
  shouldAutoSubmit,
  triesLeftMessage,
  useIdleLock,
  writeLocked,
} from "@/lib/screen-lock";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

describe("PIN entry logic", () => {
  it("adds digits up to the maximum and deletes", () => {
    expect(applyPinKey("12", "3")).toBe("123");
    expect(applyPinKey("123456", "7")).toBe("123456");
    expect(applyPinKey("12", "back")).toBe("1");
    expect(applyPinKey("", "back")).toBe("");
  });
  it("maps keyboard keys", () => {
    expect(pinKeyFromEvent("7")).toBe("7");
    expect(pinKeyFromEvent("Backspace")).toBe("back");
    expect(pinKeyFromEvent("Enter")).toBe("enter");
    expect(pinKeyFromEvent("a")).toBeNull();
  });
  it("auto-submits at the known length, else at 6", () => {
    expect(shouldAutoSubmit("1234", 4)).toBe(true);
    expect(shouldAutoSubmit("1234", null)).toBe(false);
    expect(shouldAutoSubmit("123456", null)).toBe(true);
  });
  it("allows confirm only for 4 to 6 digits", () => {
    expect(canSubmitPin("123")).toBe(false);
    expect(canSubmitPin("1234")).toBe(true);
  });
  it("words the tries left", () => {
    expect(triesLeftMessage(3)).toBe("Wrong PIN. 3 tries left.");
    expect(triesLeftMessage(1)).toBe("Wrong PIN. 1 try left.");
  });
  it("detects a missing database function", () => {
    expect(isMissingFunction({ code: "PGRST202" })).toBe(true);
    expect(isMissingFunction({ code: "42883" })).toBe(true);
    expect(isMissingFunction({ code: "HMS02" })).toBe(false);
    expect(isMissingFunction(null)).toBe(false);
  });
  it("keeps the lock flag per person in sessionStorage", () => {
    writeLocked("a", true);
    expect(readLocked("a")).toBe(true);
    expect(readLocked("b")).toBe(false);
    writeLocked("a", false);
    expect(readLocked("a")).toBe(false);
  });
});

function Harness({ onSubmit, length }: { onSubmit: (p: string) => void; length?: number | null }) {
  const [v, setV] = useState("");
  return <PinPad value={v} onChange={setV} onSubmit={onSubmit} length={length} />;
}

describe("PinPad", () => {
  it("fills dots from taps and submits at the length", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} length={4} />);
    for (const d of ["1", "2", "3"]) fireEvent.click(screen.getByRole("button", { name: d }));
    expect(screen.getByRole("img", { name: "3 of 4 numbers typed" })).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(onSubmit).toHaveBeenCalledWith("1234");
  });
  it("deletes with the delete key", () => {
    render(<Harness onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "5" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("img", { name: "0 of 6 numbers typed" })).toBeInTheDocument();
  });
  it("accepts the keyboard and the confirm key", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    for (const k of ["9", "8", "7", "6"]) fireEvent.keyDown(window, { key: k });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith("9876");
  });
  it("does not confirm a too-short PIN", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.keyDown(window, { key: "1" });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("useIdleLock", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fires after the idle time with no activity", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLock(onIdle, true));
    act(() => void vi.advanceTimersByTime(IDLE_MS - 1000));
    expect(onIdle).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });
  it("activity pushes the lock back", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLock(onIdle, true));
    act(() => void vi.advanceTimersByTime(IDLE_MS - 1000));
    fireEvent.pointerMove(window);
    act(() => void vi.advanceTimersByTime(IDLE_MS - 1000));
    expect(onIdle).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });
  it("does nothing while disabled", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLock(onIdle, false));
    act(() => void vi.advanceTimersByTime(IDLE_MS * 2));
    expect(onIdle).not.toHaveBeenCalled();
  });
  it("locks when the tab was hidden longer than the idle time", () => {
    const onIdle = vi.fn();
    let state: DocumentVisibilityState = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
    renderHook(() => useIdleLock(onIdle, true));
    state = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.setSystemTime(Date.now() + IDLE_MS + 1);
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });
  it("does not lock after a short hide", () => {
    const onIdle = vi.fn();
    let state: DocumentVisibilityState = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
    renderHook(() => useIdleLock(onIdle, true));
    state = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.setSystemTime(Date.now() + 60_000);
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onIdle).not.toHaveBeenCalled();
  });
});
