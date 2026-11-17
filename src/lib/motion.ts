import type { Transition, Variants } from "motion/react";

/**
 * JS motion presets, for interruptible or data-driven motion only (springs, layout, stamps).
 * Fixed entrances (pages, dialogs, menus, tooltips) are CSS utilities in styles.css: see "Motion".
 */
export const springs = {
  snappy: { type: "spring", stiffness: 400, damping: 30, mass: 0.8 },
  smooth: { type: "spring", stiffness: 300, damping: 30 },
  gentle: { type: "spring", stiffness: 200, damping: 25 },
} satisfies Record<string, Transition>;

/** List entrance: one container, short non-uniform stagger, nothing blocks interaction. */
export const staggerContainer: Variants = {
  animate: { transition: { staggerChildren: 0.035, delayChildren: 0.02 } },
};
export const staggerItem: Variants = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.23, 1, 0.32, 1] } },
};
