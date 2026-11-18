import { useLayoutEffect, useRef } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? () => {} : useLayoutEffect;

/** The first number in a string, for the rise-or-fall direction ("GH₵ 1,250" -> 1250). */
function firstNumber(s: string) {
  const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

/**
 * transitions.dev "number subtle change": when the value changes, only the characters that changed
 * cross-fade in place, rising when the number goes up and falling when it goes down. First paint
 * and reduced motion show the value plainly. For dashboard stats that refresh by themselves;
 * never for an amount someone is about to confirm.
 */
export function SubtleNumber({ value, className }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<string | null>(null);

  useIsoLayoutEffect(() => {
    const el = ref.current;
    const before = prev.current;
    prev.current = value;
    if (!el) return;
    if (before === null || before === value) return;
    const same = before.length === value.length;
    el.style.setProperty("--subtle-dir", firstNumber(value) >= firstNumber(before) ? "1" : "-1");
    el.classList.remove("is-animating");
    el.replaceChildren();
    [...value].forEach((ch, i) => {
      if (same && before[i] === ch) {
        el.append(ch);
        return;
      }
      const slot = document.createElement("span");
      slot.className = "t-subtle-slot";
      if (same) {
        const old = document.createElement("span");
        old.className = "t-subtle-old";
        old.setAttribute("aria-hidden", "true");
        old.textContent = before[i] ?? "";
        slot.appendChild(old);
      }
      const fresh = document.createElement("span");
      fresh.className = "t-subtle-new";
      fresh.textContent = ch;
      slot.appendChild(fresh);
      el.appendChild(slot);
    });
    void el.offsetHeight; // reflow so the animation restarts
    el.classList.add("is-animating");
  }, [value]);

  // React owns only the wrapper: the digits span is filled through innerHTML, so the effect above
  // can rebuild it after a change without fighting React's reconciliation.
  const html = value.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return (
    <span className={className}>
      <span className="sr-only">{value}</span>
      <span ref={ref} aria-hidden className="t-subtle-number" dangerouslySetInnerHTML={{ __html: html }} />
    </span>
  );
}
