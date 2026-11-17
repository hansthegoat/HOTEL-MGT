import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LogOut, Search } from "lucide-react";
import { BrandMark } from "@/components/shared/Wordmark";
import { getStaff, signOut } from "@/lib/auth";
import { cn, PROPERTY_NAME } from "@/lib/utils";
import { staffNav } from "./nav";
import { Avatar } from "./UserMenu";

/**
 * The navy sidebar (owner's reference): logo on top, every menu item visible with its word,
 * a gold pill on the page you are on, Sign out at the bottom. `compact` is the tablet rail:
 * icons with their words underneath.
 */
export function Sidebar({ compact }: { compact: boolean }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const isActive = (to: string) => (to === "/" ? path === "/" : path.startsWith(to.split("?")[0] ?? to));

  return (
    <aside
      className={cn(
        "surface-brand sticky top-0 z-30 flex h-dvh shrink-0 flex-col",
        compact ? "w-[96px] px-2" : "w-[248px] px-4",
      )}
    >
      <Link to="/" className={cn("flex flex-col items-center rounded-xl text-center", compact ? "pt-5 pb-4" : "pt-7 pb-6")}>
        <BrandMark className={compact ? "size-12" : "size-[68px]"} />
        {!compact && <span className="font-display mt-3 text-[19px] leading-tight font-bold text-white">{PROPERTY_NAME}</span>}
      </Link>

      <nav aria-label="Main" className="flex-1 overflow-y-auto">
        <ul className="flex flex-col gap-1">
          {staffNav().map((item) => {
            const active = isActive(item.to);
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center rounded-xl transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.97]",
                    compact
                      ? "min-h-[62px] flex-col justify-center gap-1 px-0.5 text-center text-[10.5px] leading-tight"
                      : "h-12 gap-3.5 px-4 text-[15px]",
                    active
                      ? "bg-[var(--ochre)] font-semibold text-[var(--shell)]"
                      : "text-[var(--muted-foreground)] hover:bg-hover hover:text-white",
                  )}
                >
                  <item.icon className={compact ? "size-[21px]" : "size-[21px] shrink-0"} strokeWidth={1.9} />
                  <span className={compact ? "line-clamp-2 max-w-full" : "truncate"}>{item.title}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-border py-4">
        <button
          type="button"
          onClick={async () => {
            await signOut();
            navigate({ to: "/login" });
          }}
          className={cn(
            "flex w-full items-center rounded-xl text-[var(--muted-foreground)] transition-colors hover:bg-hover hover:text-white",
            compact ? "flex-col gap-1 py-2 text-[11.5px]" : "h-12 gap-3.5 px-4 text-[15px]",
          )}
        >
          <LogOut className="size-[21px]" strokeWidth={1.9} />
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
    <div className="flex items-center gap-4 px-4 pt-5 md:px-6 lg:px-8">
      <button
        onClick={onSearch}
        className="flex h-12 w-full max-w-[440px] items-center gap-3 rounded-2xl bg-card px-4 text-[15px] text-subtle shadow-sm ring-1 ring-border transition-[box-shadow] hover:shadow-md"
      >
        <Search className="size-5" strokeWidth={1.9} />
        <span className="flex-1 truncate text-left">Search guests, bookings, rooms</span>
        <kbd className="hidden rounded-md border border-border px-1.5 font-sans text-[12px] lg:inline">{shortcut}</kbd>
      </button>
      <div className="ml-auto flex items-center gap-3">
        <Avatar name={me.name} className="size-11 text-[14px]" />
        <div className="hidden leading-tight sm:block">
          <b className="block text-[15px]">{me.name}</b>
          <span className="text-[13px] text-muted-foreground">{me.roles.join(" · ")}</span>
        </div>
      </div>
    </div>
  );
}
