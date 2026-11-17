import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { OPENING, type OpeningState } from "@/components/shared/RoomOpening";

/**
 * Dashboard pieces from the owner's reference: a welcome banner with a photo, number cards with a
 * soft icon tile, a room-status ring and big quick-action tiles. Numbers only from real data;
 * no trend lines until there is real history to draw.
 */

// PLACEHOLDER photo (Unsplash, not the inn): replace with a real photo. See public/placeholder/README.txt
const WELCOME_PHOTO = "/placeholder/welcome-room.jpg";

export function WelcomeBanner({ name, line, photo = WELCOME_PHOTO }: { name: string; line: string; photo?: string }) {
  return (
    <section className="relative isolate overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
      {/* Phones: a photo strip above the words. Wider screens: photo on the right half, words on the left, never overlapping. */}
      <img src={photo} alt="" aria-hidden className="h-28 w-full object-cover object-[50%_60%] md:hidden" />
      <img
        src={photo}
        alt=""
        aria-hidden
        className="absolute inset-y-0 right-0 -z-10 hidden h-full w-[50%] object-cover object-[50%_60%] md:block [mask-image:linear-gradient(to_right,transparent,black_35%)]"
      />
      <div className="px-6 py-6 sm:px-8 md:max-w-[58%] md:py-9">
        <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Welcome back, {name}!</h1>
        <p className="mt-1.5 text-[16px] text-muted-foreground sm:text-[17px]">{line}</p>
      </div>
    </section>
  );
}

type Tone = "green" | "blue" | "gold" | "purple" | "red";
const TILE: Record<Tone, string> = {
  green: "bg-[#e3f4ec] text-[var(--verd)]",
  blue: "bg-[#e7ecfc] text-[var(--guest)]",
  gold: "bg-[#fbf0dc] text-[var(--ochre-ink)]",
  purple: "bg-[#efe9fa] text-[var(--sand)]",
  red: "bg-[#fbe6e6] text-[var(--danger)]",
};

/** One number, its plain label, and an optional short note ("2 still to arrive"). */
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
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border">
      <span className={cn("grid size-14 shrink-0 place-items-center rounded-2xl", TILE[tone])}>
        <Icon className="size-7" strokeWidth={1.9} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="font-display num text-[28px] leading-none font-bold">{value}</p>
        <p className="mt-1.5 text-[15px] text-muted-foreground">{label}</p>
        {note && (
          <p
            className={cn(
              "mt-1 text-[13px] font-semibold",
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

/** Ring of room states with the total in the middle and a labelled key (never colour alone). */
export function RoomStatusRing({ counts }: { counts: Partial<Record<OpeningState, number>> }) {
  const parts = (Object.keys(OPENING) as OpeningState[]).map((s) => ({ s, n: counts[s] ?? 0 })).filter((p) => p.n > 0);
  const total = parts.reduce((a, p) => a + p.n, 0);
  const r = 52;
  const C = 2 * Math.PI * r;
  const gap = parts.length > 1 ? 4 : 0;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 140 140" className="size-[150px] shrink-0 -rotate-90" role="img" aria-label={`${total} rooms`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--hover)" strokeWidth="18" />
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
              strokeWidth="18"
              strokeDasharray={`${Math.max(len - gap, 0)} ${C}`}
              strokeDashoffset={-offset}
              className="transition-[stroke-dasharray,stroke-dashoffset] duration-500 ease-out"
            />
          );
          offset += len;
          return el;
        })}
        <g className="rotate-90 [transform-origin:70px_70px]">
          <text x="70" y="68" textAnchor="middle" className="fill-foreground font-display text-[30px] font-bold">
            {total}
          </text>
          <text x="70" y="88" textAnchor="middle" className="fill-[var(--muted-foreground)] text-[12px]">
            rooms
          </text>
        </g>
      </svg>
      <ul className="grid min-w-44 flex-1 gap-2.5">
        {parts.map((p) => (
          <li key={p.s} className="flex items-center gap-3 text-[15px]">
            <span className="size-3 rounded-full" style={{ background: OPENING[p.s].color }} />
            <span className="flex-1">{OPENING[p.s].word}</span>
            <b className="num text-[16px]">{p.n}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Big pastel tile for the jobs people do all day: icon above a short label. */
export function QuickAction({ icon: Icon, label, tone, to }: { icon: LucideIcon; label: string; tone: Tone; to: string }) {
  return (
    <Link
      to={to}
      className={cn(
        "flex min-h-[112px] flex-col items-center justify-center gap-2.5 rounded-2xl p-3 text-center text-[15px] leading-tight font-semibold text-foreground",
        "transition-[transform,box-shadow] duration-150 ease-out hover:shadow-md active:scale-[0.97]",
        TILE[tone].split(" ")[0],
      )}
    >
      <Icon className={cn("size-8", TILE[tone].split(" ")[1])} strokeWidth={1.8} aria-hidden />
      {label}
    </Link>
  );
}

/** A white rounded panel with a title row, as used across the dashboard. */
export function Panel({ title, icon: Icon, action, children, className }: { title: string; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border sm:p-6", className)}>
      <div className="mb-4 flex items-center gap-2.5">
        {Icon && <Icon className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
        <h2 className="font-display text-[19px] font-bold">{title}</h2>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}
