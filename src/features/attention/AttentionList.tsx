import { useCallback, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import {
  Ban,
  BedDouble,
  CalendarClock,
  Check,
  ChevronRight,
  CircleX,
  Eye,
  Landmark,
  Moon,
  MoonStar,
  PencilLine,
  TriangleAlert,
  UserCog,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AttentionIcon, AttentionItem, AttentionLink } from "./build";
import { timeAgo } from "./time-words";

const ICONS: Record<AttentionIcon, LucideIcon> = {
  owing: Wallet,
  cancelled: Ban,
  changed: PencilLine,
  late: CalendarClock,
  fault: TriangleAlert,
  blocked: BedDouble,
  audit: Moon,
  staff: UserCog,
  payout: Landmark,
  failed: CircleX,
  night: MoonStar,
};

const TILE_URGENT = "bg-[#fbe6e6] text-[var(--danger)]";
const TILE_REVIEW = "bg-[#fbf0dc] text-[var(--ochre-ink)]";

/** Per person, per browser for now. A database table would make it follow them across devices:
 *  see docs/database/phase3_attention_seen.sql. */
const KEY = (userId: string) => `mci-attention-seen:${userId}`;
function readSeen(userId: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(userId)) ?? "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
function writeSeen(userId: string, ids: string[]) {
  try {
    localStorage.setItem(KEY(userId), JSON.stringify(ids.slice(-500)));
  } catch {
    /* storage blocked: Seen still works until the page is closed */
  }
}

export function useSeenItems(userId: string) {
  const [seenIds, setSeen] = useState<string[]>(() => (typeof window === "undefined" ? [] : readSeen(userId)));
  const markSeen = useCallback(
    (id: string) =>
      setSeen((c) => {
        if (c.includes(id)) return c;
        const out = [...c, id];
        writeSeen(userId, out);
        return out;
      }),
    [userId],
  );
  const markAllSeen = useCallback(
    (ids: string[]) =>
      setSeen((c) => {
        const out = [...new Set([...c, ...ids])];
        writeSeen(userId, out);
        return out;
      }),
    [userId],
  );
  return { seenIds, markSeen, markAllSeen };
}

export function When({ iso, className }: { iso: string; className?: string }) {
  const d = new Date(iso);
  return (
    <time dateTime={iso} title={format(d, "EEE d MMM yyyy, HH:mm")} className={className}>
      {timeAgo(d, new Date())}
    </time>
  );
}

function ActLink({ link, children }: { link: AttentionLink; children: ReactNode }) {
  const cls =
    "inline-flex h-10 items-center gap-1 rounded-lg px-3 text-[14px] font-semibold text-[var(--guest)] transition-colors duration-150 hover:bg-card/70 active:bg-hover";
  const inner = (
    <>
      {children}
      <ChevronRight className="size-4" strokeWidth={2.2} aria-hidden />
    </>
  );
  switch (link.to) {
    case "/reservations/$id":
      return <Link to="/reservations/$id" params={link.params} className={cls}>{inner}</Link>;
    case "/maintenance/$id":
      return <Link to="/maintenance/$id" params={link.params} className={cls}>{inner}</Link>;
    case "/units/$id":
      return <Link to="/units/$id" params={link.params} className={cls}>{inner}</Link>;
    case "/night-audit":
      return <Link to="/night-audit" className={cls}>{inner}</Link>;
    case "/staff":
      return <Link to="/staff" className={cls}>{inner}</Link>;
    case "/finance/refunds":
      return <Link to="/finance/refunds" className={cls}>{inner}</Link>;
    case "/finance/reconciliation":
      return <Link to="/finance/reconciliation" className={cls}>{inner}</Link>;
  }
}

export function AttentionRow({ item, isNew, onSeen, delay = 0 }: { item: AttentionItem; isNew: boolean; onSeen: (id: string) => void; delay?: number }) {
  const Icon = ICONS[item.icon];
  return (
    <li
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "content-reveal change-fade flex flex-col gap-2 rounded-xl p-3 ring-1 ring-border sm:flex-row sm:items-center sm:gap-4 sm:px-4",
        isNew ? "changed" : "bg-card",
      )}
    >
      <div className="flex min-w-0 flex-1 gap-3">
        <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg", item.urgent ? TILE_URGENT : TILE_REVIEW)}>
          <Icon className="size-[18px]" strokeWidth={2} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-[15px] leading-snug", isNew ? "font-semibold" : "text-muted-foreground")}>{item.sentence}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
            {/* Urgency is said once: the red icon chip plus this word (never colour alone, so it stays after Seen) */}
            {item.urgent && <span className="font-bold text-danger">Act soon</span>}
            {item.who && <span>{item.who}</span>}
            {item.when ? (
              <time dateTime={item.at}>{item.when}</time>
            ) : (
              <When iso={item.at} />
            )}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pl-12 sm:pl-0">
        <ActLink link={item.link}>{item.linkLabel}</ActLink>
        {isNew ? (
          <button
            type="button"
            onClick={() => onSeen(item.id)}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-input bg-card px-3.5 text-[14px] font-semibold text-foreground shadow-xs transition-[background-color,transform] duration-150 ease-out hover:bg-hover active:scale-[0.97]"
          >
            <Eye className="size-4" strokeWidth={2} aria-hidden />
            Mark as seen
          </button>
        ) : (
          <span className="inline-flex h-10 items-center gap-1 px-2 text-[13px] font-semibold text-muted-foreground">
            <Check className="size-4" strokeWidth={2.4} aria-hidden />
            Seen
          </span>
        )}
      </div>
    </li>
  );
}

/** The rows, arriving one after another (each 40ms apart, capped so a long list never drags). */
export function AttentionList({
  items,
  seenIds,
  onSeen,
}: {
  items: AttentionItem[];
  seenIds: string[];
  onSeen: (id: string) => void;
}) {
  return (
    <ul className="grid gap-2">
      {items.map((item, i) => (
        <AttentionRow key={item.id} item={item} isNew={!seenIds.includes(item.id)} onSeen={onSeen} delay={Math.min(i, 8) * 40} />
      ))}
    </ul>
  );
}
