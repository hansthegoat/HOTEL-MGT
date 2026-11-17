import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown, Search } from "lucide-react";
import { BrandMark } from "@/components/shared/Wordmark";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn, PROPERTY_NAME } from "@/lib/utils";
import { staffNav } from "./nav";
import { UserMenu } from "./UserMenu";

/** "Ctrl K" for Windows/Android staff, "⌘K" only on a Mac (set after mount to keep SSR stable). */
function useSearchShortcut() {
  const [label, setLabel] = useState("Ctrl K");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setLabel("⌘K");
  }, []);
  return label;
}

/**
 * How many menu items fit in the bar at each width; the rest live under "More".
 * Items are in priority order (nav.ts). Index i is shown in the bar from its breakpoint up.
 */
const showFrom = (i: number) =>
  i < 4 ? "flex" : i < 5 ? "hidden lg:flex" : i < 7 ? "hidden xl:flex" : i < 9 ? "hidden 2xl:flex" : "hidden";
const inMoreUntil = (i: number) =>
  i < 4 ? "hidden" : i < 5 ? "lg:hidden" : i < 7 ? "xl:hidden" : i < 9 ? "2xl:hidden" : "";

/** The verdigris top bar for tablets and PCs: logo, labelled menu, search, account. */
export function TopNav({ onSearch }: { onSearch: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const shortcut = useSearchShortcut();
  const items = staffNav();
  const isActive = (to: string) => (to === "/" ? path === "/" : path.startsWith(to.split("?")[0] ?? to));
  const overflow = items.length > 4;
  const activeIndex = items.findIndex((n) => isActive(n.to));

  return (
    <header className="surface-brand sticky top-0 z-30 flex h-16 items-center gap-3 px-4 lg:px-6">
      <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-md pr-2" aria-label={PROPERTY_NAME}>
        <BrandMark className="size-9" />
        <span className="font-display hidden text-[15px] font-bold whitespace-nowrap xl:inline">{PROPERTY_NAME}</span>
      </Link>

      <nav aria-label="Main" className="flex h-full min-w-0 items-stretch">
        {items.map((item, i) => {
          const active = isActive(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              className={cn(
                showFrom(i),
                "relative items-center gap-2 px-3 text-[14px] whitespace-nowrap transition-[color,background-color] duration-150 ease-out hover:bg-hover",
                // the sun-ochre bar under the page you are on
                active
                  ? "font-semibold text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-1 after:rounded-t-[3px] after:bg-[var(--ochre)]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <item.icon className="size-[18px] shrink-0" strokeWidth={1.75} />
              {item.title}
            </Link>
          );
        })}
        {overflow && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "relative flex items-center gap-1.5 px-3 text-[14px] whitespace-nowrap text-muted-foreground transition-colors hover:bg-hover hover:text-foreground",
                items.length <= 9 && "2xl:hidden",
                activeIndex >= 4 &&
                  "font-semibold text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-1 after:rounded-t-[3px] after:bg-[var(--ochre)]",
              )}
            >
              More <ChevronDown className="size-4" strokeWidth={1.75} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-52">
              {items.map((item, i) => (
                <DropdownMenuItem key={item.to} asChild className={cn("gap-2.5 py-2.5 text-[14px]", inMoreUntil(i))}>
                  <Link to={item.to} className={cn(isActive(item.to) && "font-semibold")}>
                    <item.icon className="size-[18px]" strokeWidth={1.75} />
                    {item.title}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </nav>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <button
          onClick={onSearch}
          className="flex h-10 items-center gap-2 rounded-md bg-card px-3 text-[14px] text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
        >
          <Search className="size-4" strokeWidth={1.75} />
          <span className="hidden lg:inline">Search</span>
          <kbd className="hidden rounded border border-border px-1.5 font-sans text-[12px] xl:inline">{shortcut}</kbd>
        </button>
        <UserMenu variant="avatar" />
      </div>
    </header>
  );
}
