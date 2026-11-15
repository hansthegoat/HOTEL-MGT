import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/shared/Wordmark";
import { SPLASH_EVENT } from "@/lib/auth";

/** Wordmark splash on app boot and after sign-in. 600 in + 400 hold + 400 out = 1400ms. */
export function Splash() {
  const [visible, setVisible] = useState(true);
  const [run, setRun] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setVisible(false), 1000);
    return () => clearTimeout(t);
  }, [run]);
  useEffect(() => {
    const on = () => { setVisible(true); setRun((r) => r + 1); };
    window.addEventListener(SPLASH_EVENT, on);
    return () => window.removeEventListener(SPLASH_EVENT, on);
  }, []);
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={run}
          aria-hidden
          className="fixed inset-0 z-[100] flex items-center justify-center bg-background"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.4, ease: [0.4, 0, 0.2, 1] } }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          >
            <Wordmark className="text-[32px]" />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
