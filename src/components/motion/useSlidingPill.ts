import { useLayoutEffect, useRef } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? () => {} : useLayoutEffect;

/**
 * transitions.dev "tabs sliding": one pill slides under the selected option of a segmented
 * control or tab list. Put `ref` on the container (position: relative) and render
 * `<span ref={pillRef} className="t-tabs-pill …" />` inside it. The selected child is the one with
 * aria-selected="true", aria-checked="true" or data-state="active". First paint and resizes are
 * placed without a transition; only a change of selection slides (reduced motion: no slide).
 */
export function useSlidingPill<C extends HTMLElement = HTMLDivElement>(selected: unknown) {
  const ref = useRef<C>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  useIsoLayoutEffect(() => {
    const box = ref.current;
    const pill = pillRef.current;
    if (!box || !pill) return;
    const place = (animate: boolean) => {
      const el = box.querySelector<HTMLElement>('[aria-selected="true"],[aria-checked="true"],[data-state="active"]');
      if (!el) {
        pill.style.opacity = "0";
        return;
      }
      const go = () => {
        pill.style.opacity = "1";
        pill.style.transform = `translateX(${el.offsetLeft}px)`;
        pill.style.width = `${el.offsetWidth}px`;
      };
      if (animate) return go();
      const prev = pill.style.transition;
      pill.style.transition = "none";
      go();
      void pill.offsetWidth; // reflow, then restore the transition
      pill.style.transition = prev;
    };
    place(placed.current);
    placed.current = true;
    // Radix tabs change selection without a re-render of the list: watch the attribute too
    const mo = new MutationObserver(() => place(true));
    mo.observe(box, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-checked", "data-state"] });
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => {
      mo.disconnect();
      ro.disconnect();
    };
  }, [selected]);

  return { ref, pillRef };
}
