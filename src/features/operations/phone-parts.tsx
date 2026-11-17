import { motion, useReducedMotion } from "motion/react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { UnitStatus, CleaningTask } from "@/lib/operations";
import type { OpeningState } from "@/components/shared/RoomOpening";

/** Removes the grey tap flash and the double-tap zoom delay, the two things that make a web button feel like a web page. */
export const TAP = "touch-manipulation [-webkit-tap-highlight-color:transparent]";

/** The big full-width action used at the bottom of cards and screens (56px, 17px words). */
export const BIG_BUTTON = "h-14 w-full rounded-2xl text-[17px] font-bold " + TAP;

/** Room opening for a cleaning job: dirty, being cleaned, or cleaned and waiting for a check. */
export function openingFor(task: Pick<CleaningTask, "status">, unitStatus?: UnitStatus): OpeningState {
  if (task.status === "Cleaned") return "inspect";
  if (task.status === "In Progress") return "cleaning";
  if (unitStatus === "Cleaning") return "cleaning";
  return "dirty";
}

/** Plain words for the kind of clean. */
export const KIND: Record<CleaningTask["type"], { title: string; line: string }> = {
  Checkout: { title: "Guest has left", line: "Full clean" },
  Stayover: { title: "Guest is staying", line: "Light clean" },
  Deep: { title: "Deep clean", line: "Take your time" },
};

/**
 * The tick. The circle fills and the tick draws itself in 220ms; it is the same transition both
 * ways, so tapping fast never queues anything. Reduced motion collapses it (global rule).
 */
export function TickBox({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full border-2 transition-[background-color,border-color] duration-200 ease-out",
        checked ? "border-[var(--verd)] bg-[var(--verd)]" : "border-foreground/25 bg-card",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-6">
        <path
          d="M5.5 12.5l4.2 4.2L18.5 7.5"
          pathLength={1}
          fill="none"
          stroke="#fff"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            strokeDasharray: 1,
            strokeDashoffset: checked ? 0 : 1,
            transition: "stroke-dashoffset 220ms cubic-bezier(0.23, 1, 0.32, 1)",
          }}
        />
      </svg>
    </span>
  );
}

/** The success moment: a green disc pops in, then the check draws. Runs once on mount. */
export function SuccessCheck({ size = 112 }: { size?: number }) {
  const reduced = useReducedMotion();
  const d = (s: number, delay = 0) => ({ duration: reduced ? 0 : s, delay: reduced ? 0 : delay, ease: [0.23, 1, 0.32, 1] as const });
  return (
    <svg viewBox="0 0 112 112" width={size} height={size} aria-hidden>
      <motion.circle
        cx="56"
        cy="56"
        r="52"
        fill="var(--verd)"
        initial={{ scale: reduced ? 1 : 0.6, opacity: reduced ? 1 : 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={d(0.32)}
        style={{ transformOrigin: "56px 56px" }}
      />
      <motion.path
        d="M32 58l16 16 32-34"
        fill="none"
        stroke="#fff"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: reduced ? 1 : 0 }}
        animate={{ pathLength: 1 }}
        transition={d(0.3, 0.2)}
      />
    </svg>
  );
}

/** Skeleton cards shaped like the real ones, so the list does not jump when it arrives. */
export function RoomCardsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading your rooms" className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border">
          <div className="flex items-center gap-4">
            <Skeleton className="size-14 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-7 w-32" />
              <Skeleton className="h-4 w-44" />
            </div>
          </div>
          <Skeleton className="mt-4 h-14 w-full rounded-2xl" />
        </div>
      ))}
    </div>
  );
}

/** The list fades up once when real data replaces the skeleton. Nothing animates on later updates. */
export function Reveal({ children, className }: { children: React.ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
    >
      {children}
    </motion.div>
  );
}
