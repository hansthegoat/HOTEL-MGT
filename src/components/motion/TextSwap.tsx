import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/**
 * Swaps a short label in place ("Check in Ama" → "Checking in…") with a 4px blurred rise
 * instead of a hard jump. The first render does not animate; reduced motion is a plain fade.
 */
export function TextSwap({ children, className }: { children: string; className?: string }) {
  const reduce = useReducedMotion();
  const y = reduce ? 0 : 4;
  return (
    <span className={className} style={{ display: "inline-grid" }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={children}
          style={{ gridArea: "1 / 1" }}
          initial={{ opacity: 0, y, filter: "blur(2px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -y, filter: "blur(2px)" }}
          transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
