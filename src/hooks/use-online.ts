import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";

/** True while the browser has a connection. Driven by TanStack Query's onlineManager. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
    () => true,
  );
}

/** Short label shown on a disabled money button while offline. */
export const OFFLINE_REASON = "No internet";
