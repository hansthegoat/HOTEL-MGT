import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { PROPERTY_NAME } from "@/lib/utils";
import { SPLASH_EVENT } from "@/lib/auth";

/**
 * Splash on app open and after sign-in: the MCI seal builds itself.
 * The seal grows in, the ground line draws, the two buildings rise from it, the windows light up
 * bottom floor first, then "MCI" and the inn's name settle in. About 1.1s in, a short hold, 0.35s out.
 * Shown rarely (open and sign-in only), so it may take a moment; reduced motion gets a plain fade.
 * The logo's own colours never change.
 */
const MAROON = "#8b1e2d";
const CREAM = "#f8f7f1";
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

const WINDOWS: [number, number, number, number][] = [
  ...[35.4, 43, 50.2].flatMap((y) => [38.3, 44.1, 50].map((x) => [x, y, 4, 4.2] as [number, number, number, number])),
  ...[39.7, 46.2, 53].flatMap((y) => [58.2, 63.6].map((x) => [x, y, 3.3, 3.8] as [number, number, number, number])),
];
// Bottom floor first, left to right, like a building switching on at dusk
const ORDER = [...WINDOWS.keys()].sort((a, b) => WINDOWS[b]![1] - WINDOWS[a]![1] || WINDOWS[a]![0] - WINDOWS[b]![0]);

const SHOW_MS = 1500;

export function Splash() {
  const [visible, setVisible] = useState(true);
  const [run, setRun] = useState(0);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    const t = setTimeout(() => setVisible(false), reduce ? 600 : SHOW_MS);
    return () => clearTimeout(t);
  }, [run, reduce]);
  useEffect(() => {
    const on = () => {
      setVisible(true);
      setRun((r) => r + 1);
    };
    window.addEventListener(SPLASH_EVENT, on);
    return () => window.removeEventListener(SPLASH_EVENT, on);
  }, []);

  const t = (delay: number, duration = 0.45) => (reduce ? { duration: 0 } : { delay, duration, ease: EASE_OUT });

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={run}
          aria-hidden
          className="fixed inset-0 z-[100] flex items-center justify-center bg-background"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.35, ease: EASE_OUT } }}
        >
          <motion.div
            className="flex flex-col items-center gap-5"
            exit={reduce ? {} : { scale: 0.98, transition: { duration: 0.35, ease: EASE_OUT } }}
          >
            <motion.svg
              viewBox="0 0 100 100"
              className="size-28 sm:size-32"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.86 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={reduce ? { duration: 0.25 } : { duration: 0.5, ease: EASE_OUT }}
            >
              <circle cx="50" cy="50" r="50" fill={MAROON} />
              <defs>
                <clipPath id="mci-splash-ground">
                  <rect x="0" y="0" width="100" height="65.1" />
                </clipPath>
              </defs>
              {/* The buildings rise out of the ground line */}
              <g clipPath="url(#mci-splash-ground)">
                <motion.g initial={reduce ? false : { y: 44 }} animate={{ y: 0 }} transition={t(0.18, 0.55)}>
                  <path d="M35.2 31 L55.4 23.2 V65 H35.2 Z" fill={CREAM} />
                </motion.g>
                <motion.g initial={reduce ? false : { y: 32 }} animate={{ y: 0 }} transition={t(0.28, 0.5)}>
                  <rect x="55.4" y="35.2" width="13.6" height="29.8" fill={CREAM} />
                  <line x1="55.4" y1="35.2" x2="55.4" y2="65" stroke={MAROON} strokeWidth="0.4" />
                </motion.g>
              </g>
              {/* Windows switch on one after another */}
              {ORDER.map((i, n) => {
                const [x, y, w, h] = WINDOWS[i]!;
                return (
                  <motion.rect
                    key={`${x}-${y}`}
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill={MAROON}
                    initial={reduce ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={t(0.62 + n * 0.028, 0.18)}
                  />
                );
              })}
              <motion.rect
                x="42.2"
                y="57.5"
                width="7.5"
                height="7.5"
                fill={MAROON}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={t(0.58, 0.2)}
              />
              {/* Ground line draws out from the middle */}
              <motion.rect
                x="28.4"
                y="65.1"
                width="45.8"
                height="1.9"
                rx="0.95"
                fill={CREAM}
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={t(0.1, 0.4)}
              />
              <motion.text
                x="50.6"
                y="86"
                textAnchor="middle"
                fill={CREAM}
                style={{ font: "700 12.2px var(--font-serif)", letterSpacing: "0.14em" }}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={t(0.8, 0.4)}
              >
                MCI
              </motion.text>
            </motion.svg>
            <motion.p
              className="font-display text-[22px] font-bold tracking-tight text-foreground sm:text-[26px]"
              initial={reduce ? false : { opacity: 0, y: 8, filter: "blur(3px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={t(0.9, 0.45)}
            >
              {PROPERTY_NAME}
            </motion.p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
