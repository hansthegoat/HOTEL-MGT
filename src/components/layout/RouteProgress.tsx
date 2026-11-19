import { useRouterState } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

/** 2px accent bar on route change; eases out over 300ms. */
export function RouteProgress() {
  const href = useRouterState({ select: (s) => s.location.href });
  const [key, setKey] = useState<string | null>(null);
  const [first, setFirst] = useState(true);
  useEffect(() => {
    if (first) { setFirst(false); return; }
    setKey(href);
    const t = setTimeout(() => setKey(null), 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href]);
  return (
    <AnimatePresence>
      {key && (
        <motion.div
          key={key}
          className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-accent"
          initial={{ scaleX: 0, opacity: 1 }}
          animate={{ scaleX: 1, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] /* --ease-smooth-out */ } }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
        />
      )}
    </AnimatePresence>
  );
}
