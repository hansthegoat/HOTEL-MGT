import type { Transition } from "motion/react";

/**
 * JS motion presets, for interruptible or data-driven motion only (springs, layout, stamps).
 * Fixed entrances (pages, dialogs, menus, tooltips) are CSS utilities in styles.css: see "Motion".
 */
export const springs = {
  snappy: { type: "spring", stiffness: 400, damping: 30, mass: 0.8 },
  smooth: { type: "spring", stiffness: 300, damping: 30 },
  gentle: { type: "spring", stiffness: 200, damping: 25 },
} satisfies Record<string, Transition>;
