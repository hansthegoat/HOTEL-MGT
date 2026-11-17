import { useRef } from "react";

/**
 * Lets a money action start only once until it settles. `isPending` alone is not enough: it updates
 * a moment after the click, so a fast double-tap could still start the action twice.
 */
export function useSingleFlight() {
  const busy = useRef(false);
  return (start: (done: () => void) => void) => {
    if (busy.current) return;
    busy.current = true;
    start(() => {
      busy.current = false;
    });
  };
}
