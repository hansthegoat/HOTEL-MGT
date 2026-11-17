import { useCallback, useRef } from "react";

/** Shake an element once to say "that's wrong" (wrong password, wrong code). Replays on every call. */
export function useShake<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const shake = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove("shake");
    void el.offsetWidth; // reflow so the animation restarts
    el.classList.add("shake");
  }, []);
  return [ref, shake] as const;
}
