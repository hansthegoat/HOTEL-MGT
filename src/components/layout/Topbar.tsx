import { useEffect, useState } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Search, ChevronLeft } from "lucide-react";
import { staffNav, titleForPath } from "./nav";
import { UserMenu } from "./UserMenu";
import { Button } from "@/components/ui/button";

/** "Ctrl K" for Windows/Android staff, "⌘K" only on a Mac (set after mount to keep SSR stable). */
function useSearchShortcut() {
  const [label, setLabel] = useState("Ctrl K");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setLabel("⌘K");
  }, []);
  return label;
}

export function Topbar({ onSearch, mobile }: { onSearch: () => void; mobile: boolean }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const title = titleForPath(path);
  const shortcut = useSearchShortcut();
  // Main screens (anything in the menu) have no Back arrow; deeper pages do
  const isMainScreen = path === "/" || staffNav().some((item) => item.to === path);

  if (mobile) {
    return (
      <header className="surface-brand sticky top-0 z-20 flex h-14 items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
        {isMainScreen ? (
          <span className="w-10" />
        ) : (
          <Button variant="ghost" size="icon" aria-label="Back" onClick={() => router.history.back()}>
            <ChevronLeft strokeWidth={1.75} />
          </Button>
        )}
        <h1 className="flex-1 truncate text-center font-serif text-[18px] font-semibold">{title}</h1>
        <Button variant="ghost" size="icon" aria-label="Search" onClick={onSearch}>
          <Search strokeWidth={1.75} />
        </Button>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-20 grid h-14 grid-cols-[1fr_minmax(0,420px)_1fr] items-center gap-4 border-b border-border bg-background px-6">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px] whitespace-nowrap text-muted-foreground">
        {/* The property name only where it fits whole; tablets show just the page name */}
        <Link to="/" className="hidden hover:text-foreground xl:inline">
          Megalos Charis Inn
        </Link>
        <span aria-hidden className="hidden xl:inline">
          /
        </span>
        <span className="text-foreground">{path === "/" ? "Overview" : title}</span>
      </nav>
      <button
        onClick={onSearch}
        className="flex h-10 w-full items-center gap-2 rounded-md border border-border bg-card px-3 text-[14px] text-muted-foreground shadow-sm transition-colors hover:border-foreground/15"
      >
        <Search className="size-4" strokeWidth={1.75} />
        <span className="flex-1 truncate text-left">Search guests, bookings, rooms</span>
        <kbd className="rounded border border-border bg-hover px-1.5 font-sans text-[12px]">{shortcut}</kbd>
      </button>
      <div className="flex items-center justify-end gap-1">
        <UserMenu variant="avatar" />
      </div>
    </header>
  );
}
