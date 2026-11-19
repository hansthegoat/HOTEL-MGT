import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * The signature of the Breeze block world: each room is an opening in a breeze-block wall, and the
 * opening shows the room's state. Open with a tick = ready to sell. Filled = a guest is in.
 * Hatched = dirty. Half-filled = being cleaned. Dashed with a dot = cleaned, waiting for a check.
 * Filled red with a cross = fault, do not sell.
 *
 * Every layer is always drawn and only its opacity/scale changes, so a state change fills or
 * empties the opening with a CSS transition (--duration-fast, 250ms, ease-out; layers start no smaller than .85, like an icon swap) that can be interrupted. Reduced
 * motion collapses it (global rule in styles.css). Colour never carries meaning alone: each state
 * has its own shape, and screens pair it with a word (StateWord / StateTag).
 */
export type OpeningState = "ready" | "guest" | "dirty" | "cleaning" | "inspect" | "blocked";

export const OPENING: Record<OpeningState, { word: string; color: string; ink: string; meaning: string }> = {
  ready: { word: "Ready", color: "var(--verd)", ink: "var(--verd)", meaning: "can be sold" },
  guest: { word: "Guest in", color: "var(--guest)", ink: "var(--guest)", meaning: "someone is staying" },
  dirty: { word: "Dirty", color: "var(--ochre)", ink: "var(--ochre-ink)", meaning: "needs cleaning" },
  cleaning: { word: "Cleaning", color: "var(--ochre)", ink: "var(--ochre-ink)", meaning: "being cleaned now" },
  inspect: { word: "Check", color: "var(--sand)", ink: "var(--sand)", meaning: "cleaned, waiting for a check" },
  blocked: { word: "Fault", color: "var(--danger)", ink: "var(--danger)", meaning: "broken, do not sell" },
};

const T = "transition-[opacity,transform] duration-[var(--duration-fast)] ease-out [transform-box:fill-box] [transform-origin:center]";
const on = (show: boolean, scaleFrom = 0.85) => ({
  opacity: show ? 1 : 0,
  transform: show ? "scale(1)" : `scale(${scaleFrom})`,
});

export function RoomOpening({ state, size = 48, className }: { state: OpeningState; size?: number; className?: string | undefined }) {
  const clip = useId();
  const c = OPENING[state].color;
  const hole = "M28 10a18 18 0 1 1 0 36a18 18 0 1 1 0-36Z";
  const ring = state === "ready" || state === "dirty" || state === "cleaning";
  return (
    <svg
      viewBox="0 0 56 56"
      width={size}
      height={size}
      role="img"
      aria-label={OPENING[state].word}
      className={cn("shrink-0", className)}
    >
      <defs>
        <clipPath id={clip}>
          <path d={hole} />
        </clipPath>
      </defs>
      {/* the block */}
      <rect x="1.5" y="1.5" width="53" height="53" rx="7" fill="var(--limestone)" stroke="var(--border)" />
      {/* the opening, always present */}
      <path d={hole} fill="#fff" />
      {/* solid fill: guest / fault */}
      <path d={hole} fill={c} className={T} style={on(state === "guest" || state === "blocked")} />
      {/* hatch: dirty */}
      <g clipPath={`url(#${clip})`} className={T} style={on(state === "dirty", 0.85)}>
        <path d="M2 44L44 2M10 52L52 10M-6 36L36-6M18 60L60 18" stroke={c} strokeWidth="3.4" />
      </g>
      {/* half: cleaning */}
      <path d="M28 10a18 18 0 0 1 0 36Z" fill={c} className={T} style={on(state === "cleaning", 0.85)} />
      {/* ring for open states, dashed ring for "check" */}
      <path d={hole} fill="none" stroke={c} strokeWidth="4" className={T} style={on(ring, 0.9)} />
      <path d={hole} fill="none" stroke={c} strokeWidth="3.5" strokeDasharray="6 4.5" className={T} style={on(state === "inspect", 0.9)} />
      {/* glyphs */}
      <path d="M20 28.5l5.5 5.5 11-12" fill="none" stroke={c} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" className={T} style={on(state === "ready", 0.85)} />
      <g fill="#fff" className={T} style={on(state === "guest", 0.85)}>
        <circle cx="28" cy="23.5" r="5" />
        <path d="M18.5 37.5c1.8-5 5.2-7.5 9.5-7.5s7.7 2.5 9.5 7.5Z" />
      </g>
      <path d="M21.5 21.5l13 13M34.5 21.5l-13 13" stroke="#fff" strokeWidth="4" strokeLinecap="round" className={T} style={on(state === "blocked", 0.85)} />
      <circle cx="28" cy="28" r="4.5" fill={c} className={T} style={on(state === "inspect", 0.85)} />
    </svg>
  );
}

/** The state word in its ink: short, bold, the same word everywhere. */
export function StateWord({ state, className }: { state: OpeningState; className?: string | undefined }) {
  return (
    <span className={cn("text-[13px] font-bold", className)} style={{ color: OPENING[state].ink }}>
      {OPENING[state].word}
    </span>
  );
}

/** Small inline version for lists, tables and keys: a mini opening plus the word. */
export function StateTag({ state, className }: { state: OpeningState; className?: string | undefined }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <RoomOpening state={state} size={20} />
      <StateWord state={state} />
    </span>
  );
}
