import { motion } from "motion/react";
import type { ReactNode } from "react";
import { staggerContainer, staggerItem } from "@/lib/motion";

/** A 6px settle on arrival. CSS, not JS, so it stays smooth while the route's data is loading. */
export function PageTransition({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}

export function FadeIn({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
      {children}
    </motion.div>
  );
}

export function StaggerList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.ul className={className} variants={staggerContainer} initial="initial" animate="animate">
      {children}
    </motion.ul>
  );
}
export const StaggerItem = motion.li;
export { staggerItem };
