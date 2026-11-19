import { useSyncExternalStore } from "react";
import { getQueue, queueUsable, subscribeQueue, type QueueEntry } from "./queue";

const EMPTY: readonly QueueEntry[] = [];

/** Everything waiting on this phone (all people; screens filter by person when needed). */
export function useQueue(): readonly QueueEntry[] {
  return useSyncExternalStore(subscribeQueue, getQueue, () => EMPTY);
}

/** null = not checked yet, false = this phone cannot keep work without signal. */
export function useQueueUsable(): boolean | null {
  return useSyncExternalStore(subscribeQueue, queueUsable, () => null);
}
