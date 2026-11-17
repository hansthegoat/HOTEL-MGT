import { useCallback, useEffect, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { cn } from "@/lib/utils";

const KEY = (scope: string) => `mci-changed:${scope}`;
const read = (scope: string): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY(scope)) ?? "[]");
  } catch {
    return [];
  }
};
const write = (scope: string, ids: string[]) => {
  try {
    sessionStorage.setItem(KEY(scope), JSON.stringify(ids));
  } catch {
    /* storage blocked: highlights still work for this page view */
  }
};

/**
 * Held change highlights (from the departures board): when a row's data changes after the screen
 * has loaded (a room becomes ready, an arrival time moves), that row stays marked until someone
 * taps Seen. Nothing is marked on first load. `signature` is the part of the row that matters.
 */
export function useHeldChanges<T>(scope: string, items: T[] | undefined, id: (t: T) => string, signature: (t: T) => string) {
  const prev = useRef<Map<string, string> | null>(null);
  const [changed, setChanged] = useState<string[]>(() => (typeof window === "undefined" ? [] : read(scope)));

  useEffect(() => {
    if (!items) return;
    const next = new Map(items.map((t) => [id(t), signature(t)]));
    const before = prev.current;
    prev.current = next;
    if (!before) return; // first load: nothing has "changed" yet
    const fresh = [...next].filter(([k, v]) => before.has(k) && before.get(k) !== v).map(([k]) => k);
    if (!fresh.length) return;
    setChanged((c) => {
      const out = [...new Set([...c, ...fresh])];
      write(scope, out);
      return out;
    });
    // id/signature are expected to be stable selectors
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, scope]);

  const seen = useCallback(
    (key: string) =>
      setChanged((c) => {
        const out = c.filter((k) => k !== key);
        write(scope, out);
        return out;
      }),
    [scope],
  );

  return { isChanged: (key: string) => changed.includes(key), seen, count: changed.length };
}

/** "Just changed" label with its Seen button. Put it inside a row or cell that has the `changed` class. */
export function SeenMark({ onSeen, className }: { onSeen: () => void; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="rounded-[4px] bg-[var(--ochre)] px-1.5 py-0.5 text-[11.5px] font-bold text-[#3a2400]">Just changed</span>
      <button
        type="button"
        onClick={onSeen}
        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-foreground px-2.5 text-[13px] font-semibold text-background transition-transform duration-150 ease-out active:scale-[0.97]"
      >
        <Eye className="size-3.5" strokeWidth={2} aria-hidden />
        Seen
      </button>
    </span>
  );
}
