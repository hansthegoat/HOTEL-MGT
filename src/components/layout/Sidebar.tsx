import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LogOut, Search } from "lucide-react";
import { BrandMark } from "@/components/shared/Wordmark";
import { getStaff, signOut } from "@/lib/auth";
import { cn, PROPERTY_NAME } from "@/lib/utils";
import { staffNav, type NavItem } from "./nav";
import { Avatar } from "./UserMenu";

/** Menu groups, by path. Front-line staff (five items or fewer) see one plain list. */
const GROUPS: { label: string; paths: string[] }[] = [
  { label: "Front desk", paths: ["/", "/front-desk", "/reservations", "/calendar", "/guests", "/guest-register"] },
  { label: "Rooms", paths: ["/housekeeping", "/maintenance", "/units"] },
  { label: "Money", paths: ["/finance", "/finance/payments", "/finance/refunds", "/extras", "/night-audit", "/reports"] },
  { label: "Team", paths: ["/staff", "/settings"] },
];

function grouped(items: NavItem[]) {
  if (items.length <= 5) return [{ label: "", items }];
  const out = GROUPS.map((g) => ({ label: g.label, items: items.filter((i) => g.paths.includes(i.to)) }));
  const rest = items.filter((i) => !GROUPS.some((g) => g.paths.includes(i.to)));
  if (rest.length) out.push({ label: "More", items: rest });
  return out.filter((g) => g.items.length);
}

/**
 * The navy sidebar (owner's reference): logo on top, every menu item visible with its word,
 * a gold pill on the page you are on, Sign out at the bottom. `compact` is the tablet rail:
 * icons with their words underneath. Groups are quiet labels (wide) or hairlines (compact).
 * The pill does not slide between items: people change page all day, so it simply moves.
 */
export function Sidebar({ compact }: { compact: boolean }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const items = staffNav();
  // The pill goes on the item whose address matches the most of the current page, so /finance/payments
  // lights up "Payments", not also "Money" (/finance).
  const bare = (to: string) => to.split("?")[0] ?? to;
  const matches = (to: string) => (bare(to) === "/" ? path === "/" : path === bare(to) || path.startsWith(`${bare(to)}/`));
  const best = items.filter((i) => matches(i.to)).sort((a, b) => bare(b.to).length - bare(a.to).length)[0]?.to;
  const isActive = (to: string) => to === best;
  const groups = grouped(items);

  return (
    <aside
      className={cn(
        "surface-brand sticky top-0 z-30 flex h-dvh shrink-0 flex-col",
        compact ? "w-[92px] px-2" : "w-[248px] px-3",
      )}
    >
      <Link
        to="/"
        className={cn("flex items-center rounded-xl", compact ? "justify-center pt-5 pb-4" : "gap-3 px-2 pt-6 pb-5")}
      >
        <BrandMark className={compact ? "size-12" : "size-11"} />
        {!compact && (
          <span className="min-w-0 leading-tight">
            <span className="font-display block text-[16px] font-bold text-white">{PROPERTY_NAME}</span>
            <span className="block text-[12.5px] text-[var(--muted-foreground)]">Staff app</span>
          </span>
        )}
      </Link>

      <nav aria-label="Main" className="-mx-1 flex-1 overflow-y-auto px-1 pb-2">
        {groups.map((g, gi) => (
          <div key={g.label || gi} className={cn(gi > 0 && (compact ? "mt-2 border-t border-border pt-2" : "mt-4"))}>
            {g.label && !compact && <p className="px-3 pb-1.5 text-[12px] font-semibold text-[var(--subtle)]">{g.label}</p>}
            <ul className="flex flex-col gap-0.5">
              {g.items.map((item) => {
                const active = isActive(item.to);
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center rounded-[10px] transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.97]",
                        compact
                          ? "min-h-[60px] flex-col justify-center gap-1 px-0.5 text-center text-[11px] leading-tight"
                          : "h-11 gap-3 px-3 text-[14.5px]",
                        active
                          ? "bg-[var(--ochre)] font-semibold text-[var(--shell)] shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_1px_2px_rgb(0_0_0/0.25)]"
                          : "text-[var(--muted-foreground)] hover:bg-hover hover:text-white",
                      )}
                    >
                      <item.icon className="size-5 shrink-0" strokeWidth={active ? 2.1 : 1.8} aria-hidden />
                      <span className={compact ? "line-clamp-2 max-w-full" : "truncate"}>{item.title}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-border py-3">
        <button
          type="button"
          onClick={async () => {
            await signOut();
            navigate({ to: "/login" });
          }}
          className={cn(
            "flex w-full cursor-pointer items-center rounded-[10px] text-[var(--muted-foreground)] transition-[color,background-color,transform] duration-150 ease-out hover:bg-hover hover:text-white active:scale-[0.97]",
            compact ? "min-h-[56px] flex-col justify-center gap-1 text-[11px]" : "h-11 gap-3 px-3 text-[14.5px]",
          )}
        >
          <LogOut className="size-5" strokeWidth={1.8} aria-hidden />
          Sign out
        </button>
      </div>
    </aside>
  );
}

/** "Ctrl K" for Windows/Android staff, "⌘K" only on a Mac (set after mount to keep SSR stable). */
function useSearchShortcut() {
  const [label, setLabel] = useState("Ctrl K");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setLabel("⌘K");
  }, []);
  return label;
}

/** The light bar above each page on tablet and PC: search on the left, who is signed in on the right. */
export function PageBar({ onSearch }: { onSearch: () => void }) {
  const me = getStaff();
  const shortcut = useSearchShortcut();
  return (
    <div className="mx-auto flex w-full max-w-[1440px] items-center gap-4 px-4 pt-5 md:px-6 lg:px-8">
      <button
        type="button"
        onClick={onSearch}
        className="flex h-11 w-full max-w-[420px] cursor-pointer items-center gap-2.5 rounded-xl bg-card px-3.5 text-[14.5px] text-subtle shadow-xs ring-1 ring-input transition-[box-shadow,color] duration-150 hover:text-muted-foreground hover:ring-foreground/20"
      >
        <Search className="size-[18px]" strokeWidth={2} aria-hidden />
        <span className="flex-1 truncate text-left">Search guests, bookings, rooms</span>
        <kbd className="hidden rounded-md bg-hover px-1.5 py-0.5 font-sans text-[12px] font-medium text-muted-foreground ring-1 ring-border lg:inline">
          {shortcut}
        </kbd>
      </button>
      <Link
        to="/account"
        className="ml-auto flex items-center gap-3 rounded-xl py-1 pr-2 pl-1 transition-colors duration-150 hover:bg-card"
      >
        <Avatar name={me.name} className="size-10 border-0 bg-[var(--shell)] text-[13px] text-white" />
        <span className="hidden leading-tight sm:block">
          <b className="block text-[14.5px] font-semibold">{me.name}</b>
          <span className="text-[12.5px] text-muted-foreground">{me.roles.join(" · ")}</span>
        </span>
      </Link>
    </div>
  );
}
