import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { OPENING, type OpeningState } from "@/components/shared/RoomOpening";
import { SubtleNumber } from "@/components/motion/SubtleNumber";

/**
 * Dashboard pieces from the owner's reference: a welcome banner with a photo, number cards with a
 * soft icon tile, a room-status ring and quick-action tiles. Numbers only from real data;
 * no trend lines until there is real history to draw.
 */

// PLACEHOLDER photo (Unsplash, not the inn): replace with a real photo. See public/placeholder/README.txt
const WELCOME_PHOTO = "/placeholder/welcome-room.jpg";

/** "Good morning" until noon, "Good afternoon" until 17:00, then "Good evening". */
export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function WelcomeBanner({ name, line, photo = WELCOME_PHOTO }: { name: string; line: string; photo?: string }) {
  // The hour is read after mount so the server render and the first client render agree
  const [hello, setHello] = useState("Hello");
  useEffect(() => setHello(greeting()), []);
  return (
    <section className="relative isolate overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
      {/* Phones: a photo strip above the words. Wider screens: photo on the right half, words on the left, never overlapping. */}
      <img src={photo} alt="" aria-hidden className="h-24 w-full object-cover object-[50%_60%] md:hidden" />
      <img
        src={photo}
        alt=""
        aria-hidden
        className="absolute inset-y-0 right-0 -z-10 hidden h-full w-[46%] object-cover object-[50%_60%] md:block [mask-image:linear-gradient(to_right,transparent,black_30%)]"
      />
      <div className="px-5 py-5 sm:px-7 md:max-w-[58%] md:py-8">
        <h1 className="font-display text-[26px] leading-tight font-bold tracking-[-0.02em] sm:text-[30px]">
          {hello}, {name}
        </h1>
        <p className="mt-1 text-[15px] text-muted-foreground sm:text-[16px]">{line}</p>
      </div>
    </section>
  );
}

type Tone = "green" | "blue" | "gold" | "purple" | "red";
/** Functional tints: green = go/money in, blue = guests, gold = money, purple = waiting, red = owed or wrong. */
const TILE: Record<Tone, string> = {
  green: "bg-[#e3f4ec] text-[var(--verd)]",
  blue: "bg-[#e7ecfc] text-[var(--guest)]",
  gold: "bg-[#fbf0dc] text-[var(--ochre-ink)]",
  purple: "bg-[#efe9fa] text-[var(--sand)]",
  red: "bg-[#fbe6e6] text-[var(--danger)]",
};

/**
 * One number, its plain label, and an optional short note ("2 still to arrive"). A plain string or
 * number value changes quietly in place (SubtleNumber) when the data refreshes.
 */
export function StatCard({
  icon: Icon,
  tone,
  value,
  label,
  note,
  noteTone,
}: {
  icon: LucideIcon;
  tone: Tone;
  value: ReactNode;
  label: string;
  note?: string;
  noteTone?: "good" | "bad";
}) {
  const shown = typeof value === "string" || typeof value === "number" ? <SubtleNumber value={String(value)} /> : value;
  return (
    <div className="flex h-full flex-col gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] font-medium text-muted-foreground">{label}</p>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TILE[tone])}>
          <Icon className="size-[18px]" strokeWidth={2} aria-hidden />
        </span>
      </div>
      <div className="min-w-0">
        <p className="font-display num text-[28px] leading-none font-bold tracking-[-0.02em]">{shown}</p>
        {note && (
          <p
            className={cn(
              "mt-2 text-[13px] font-semibold",
              noteTone === "bad" ? "text-danger" : noteTone === "good" ? "text-[var(--verd)]" : "text-muted-foreground",
            )}
          >
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Ring of room states with the total in the middle and a labelled key (never colour alone).
 * The segments grow in from empty once, then morph when the counts change (500ms, smooth out).
 */
export function RoomStatusRing({ counts }: { counts: Partial<Record<OpeningState, number>> }) {
  const parts = (Object.keys(OPENING) as OpeningState[]).map((s) => ({ s, n: counts[s] ?? 0 })).filter((p) => p.n > 0);
  const total = parts.reduce((a, p) => a + p.n, 0);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const r = 52;
  const C = 2 * Math.PI * r;
  const gap = parts.length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 140 140" className="size-[148px] shrink-0 -rotate-90" role="img" aria-label={`${total} rooms`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--hover)" strokeWidth="16" />
        {parts.map((p) => {
          const len = (p.n / Math.max(total, 1)) * C;
          const el = (
            <circle
              key={p.s}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={OPENING[p.s].color}
              strokeWidth="16"
              strokeDasharray={`${drawn ? Math.max(len - gap, 0) : 0} ${C}`}
              strokeDashoffset={drawn ? -offset : 0}
              style={{ transitionDuration: "var(--duration-very-slow)", transitionTimingFunction: "var(--ease-smooth-out)" }}
              className="transition-[stroke-dasharray,stroke-dashoffset]"
            />
          );
          offset += len;
          return el;
        })}
        <g className="rotate-90 [transform-origin:70px_70px]">
          <text x="70" y="70" textAnchor="middle" className="fill-foreground font-display text-[30px] font-bold">
            {total}
          </text>
          <text x="70" y="88" textAnchor="middle" className="fill-[var(--muted-foreground)] text-[12px]">
            rooms
          </text>
        </g>
      </svg>
      <ul className="grid min-w-44 flex-1 gap-1">
        {parts.map((p) => (
          <li key={p.s} className="flex h-9 items-center gap-3 border-b border-border text-[15px] last:border-b-0">
            <span className="size-2.5 rounded-full" style={{ background: OPENING[p.s].color }} aria-hidden />
            <span className="flex-1">{OPENING[p.s].word}</span>
            <b className="num text-[15px] font-semibold">{p.n}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Quick-action tile for the jobs people do all day: a tinted icon above a short label, on white. */
export function QuickAction({ icon: Icon, label, tone, to }: { icon: LucideIcon; label: string; tone: Tone; to: string }) {
  return (
    <Link to={to} className={quickTileClass}>
      <span className={cn("grid size-11 place-items-center rounded-xl", TILE[tone])}>
        <Icon className="size-[22px]" strokeWidth={1.9} aria-hidden />
      </span>
      {label}
    </Link>
  );
}

/** Shared by QuickAction and Overview's QuickTile so both read the same. */
export const quickTileClass = cn(
  "flex min-h-[104px] flex-col items-center justify-center gap-2.5 rounded-xl bg-card p-3 text-center text-[15px] leading-tight font-semibold text-foreground ring-1 ring-border",
  "transition-[transform,box-shadow,background-color] duration-150 ease-out hover:bg-hover/40 hover:shadow-md active:scale-[0.97]",
);
export { TILE as QUICK_TILE_TONE };

/**
 * A white rounded panel with a title row, as used across the dashboard. `icon` is accepted for
 * older call sites but no longer drawn: a heading reads better without a decorative glyph.
 */
export function Panel({ title, action, children, className }: { title: string; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border sm:p-6", className)}>
      <div className="mb-4 flex min-h-8 items-center gap-3">
        <h2 className="font-display text-[17px] font-bold tracking-[-0.01em]">{title}</h2>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}
