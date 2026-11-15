import type { Transition, Variants } from "motion/react";

export const springs = {
  snappy: { type: "spring", stiffness: 400, damping: 30, mass: 0.8 },
  smooth: { type: "spring", stiffness: 300, damping: 30 },
  gentle: { type: "spring", stiffness: 200, damping: 25 },
} satisfies Record<string, Transition>;

export const tap = { scale: 0.98 };

export const modalVariants: Variants = {
  initial: { opacity: 0, scale: 0.96, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } },
  exit: { opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } },
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { ...springs.gentle, duration: 0.3 } },
};

export const staggerContainer: Variants = {
  animate: { transition: { staggerChildren: 0.03 } },
};
export const staggerItem: Variants = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0, transition: springs.smooth },
};
