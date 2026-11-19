import { useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { signOut } from "@/lib/auth";
import type { SignedOutReason } from "./quick-lock";

const PIN_RESET_KEY = "hms_pin_reset";

/** Remember on this device that the person asked to choose a new PIN after their next full sign-in. */
export function markPinReset(userId: string) {
  try {
    window.localStorage.setItem(`${PIN_RESET_KEY}:${userId}`, "1");
  } catch {
    // Storage blocked: they can still change the PIN in My account
  }
}
export function hasPinReset(userId: string): boolean {
  try {
    return window.localStorage.getItem(`${PIN_RESET_KEY}:${userId}`) === "1";
  } catch {
    return false;
  }
}
export function clearPinReset(userId: string) {
  try {
    window.localStorage.removeItem(`${PIN_RESET_KEY}:${userId}`);
  } catch {
    // ignore
  }
}

/** Signs out on this device and opens the sign-in page with the reason, coming back here afterwards. */
export function useFullSignOut() {
  const navigate = useNavigate();
  return useCallback(
    async (reason: SignedOutReason | null) => {
      const { pathname, search, hash } = window.location;
      const back = `${pathname}${search}${hash}`;
      try {
        await signOut();
      } finally {
        await navigate({
          to: "/login",
          search: { ...(reason ? { reason } : {}), ...(pathname === "/" || reason === null ? {} : { redirect: back }) },
          replace: true,
        });
      }
    },
    [navigate],
  );
}
