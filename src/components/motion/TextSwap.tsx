import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/**
 * Swaps a short label in place ("Check in Ama" → "Checking in…") with a 4px blurred rise
 * instead of a hard jump. The first render does not animate; reduced motion swaps at once
 * (MotionConfig reducedMotion="user" does not stop opacity or filter, so it is skipped here).
 */
export function TextSwap({ children, className }: { children: string; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <span className={className}>{children}</span>;
  return (
    <span className={className} style={{ display: "inline-grid" }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={children}
          style={{ gridArea: "1 / 1" }}
          initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -4, filter: "blur(2px)" }}
          // --duration-quick (150ms), --ease-smooth-out cubic-bezier(.22,1,.36,1)
          transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
