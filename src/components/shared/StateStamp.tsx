import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BedDouble, Check, CircleCheck, Search, Sparkles, Wrench, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The Room Board's signature: a round ink stamp carrying one state word, like the stamps pressed
 * into Adinkra cloth and onto "PAID" receipts. Colour never carries the meaning alone: every
 * stamp has an icon and a word.
 */
export type StampState = "ready" | "guest" | "dirty" | "cleaning" | "inspect" | "blocked" | "paid" | "void";

// One short plain word per state (five letters at most), so it reads at 13px inside the ring. Inks are limited to
// the approved roles: green ink (ready/paid), maroon (identity: a guest is in), amber (needs work),
// red-orange (problem).
const STAMPS: Record<StampState, { word: string; ink: string; icon: typeof Check }> = {
  ready: { word: "Ready", ink: "var(--brand-green-ink)", icon: CircleCheck },
  guest: { word: "Guest", ink: "var(--brand-maroon)", icon: BedDouble },
  dirty: { word: "Dirty", ink: "var(--warning)", icon: Sparkles },
  cleaning: { word: "Dirty", ink: "var(--warning)", icon: Sparkles },
  inspect: { word: "Wait", ink: "var(--warning)", icon: Search },
  blocked: { word: "Fault", ink: "var(--danger)", icon: Wrench },
  paid: { word: "Paid", ink: "var(--brand-green-ink)", icon: Check },
  void: { word: "Void", ink: "var(--danger)", icon: XCircle },
};

export const stampWord = (state: StampState) => STAMPS[state].word;

export function StateStamp({
  state,
  size = 68,
  className,
}: {
  state: StampState;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const { word, ink, icon: Icon } = STAMPS[state];
  return (
    <span
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={word}
    >
      {/* initial={false}: no press on first paint, only when the state actually changes */}
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={state}
          className="absolute inset-0 grid place-items-center rounded-full"
          style={{ color: ink, border: `2.5px solid ${ink}`, rotate: -7 }}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.35, rotate: -16 }}
          animate={{ opacity: 1, scale: 1, rotate: -7 }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          transition={{ duration: reduce ? 0.01 : 0.32, ease: [0.16, 1, 0.3, 1] }}
        >
          <span className="absolute inset-[4px] rounded-full" style={{ border: `1px solid ${ink}`, opacity: 0.55 }} />
          <span className="relative flex flex-col items-center gap-0.5 text-center">
            <Icon className="size-[17px]" strokeWidth={2.25} aria-hidden />
            <span className="text-[13px] leading-none font-bold tracking-normal uppercase">{word}</span>
          </span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Small inline version for lists and tables (same words, same inks, no rotation). */
export function StampTag({ state, className }: { state: StampState; className?: string }) {
  const { word, ink, icon: Icon } = STAMPS[state];
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border-[1.5px] px-2.5 text-[13px] font-bold tracking-[0.02em] uppercase",
        className,
      )}
      style={{ color: ink, borderColor: ink }}
    >
      <Icon className="size-3.5" strokeWidth={2.5} aria-hidden />
      {word}
    </span>
  );
}

