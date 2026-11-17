import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Bell, Search, ChevronLeft, Menu } from "lucide-react";
import { titleForPath } from "./nav";
import { UserMenu } from "./UserMenu";
import { Button } from "@/components/ui/button";

export function Topbar({ onSearch, mobile, onMenu }: { onSearch: () => void; mobile: boolean; onMenu: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const title = titleForPath(path);

  if (mobile) {
    return (
      <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-border bg-background/95 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-none">
        {path !== "/" ? (
          <Button variant="ghost" size="icon" aria-label="Back" onClick={() => router.history.back()}>
            <ChevronLeft strokeWidth={1.5} />
          </Button>
        ) : (
          <span className="w-9" />
        )}
        <h1 className="flex-1 text-center text-[15px] font-medium">{title}</h1>
        <Button variant="ghost" size="icon" aria-label="Search" onClick={onSearch}>
          <Search strokeWidth={1.5} />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Menu" onClick={onMenu}>
          <Menu strokeWidth={1.5} />
        </Button>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-20 grid h-14 grid-cols-[1fr_minmax(0,420px)_1fr] items-center gap-4 border-b border-border bg-background px-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Megalos Charis Inn</Link>
        {path !== "/" && (
          <>
            <span aria-hidden>/</span>
            <span className="text-foreground">{title}</span>
          </>
        )}
        {path === "/" && (
          <>
            <span aria-hidden>/</span>
            <span className="text-foreground">Overview</span>
          </>
        )}
      </nav>
      <button
        onClick={onSearch}
        className="flex h-9 w-full items-center gap-2 rounded-md border border-border bg-card px-3 text-[13px] text-muted-foreground shadow-sm transition-colors hover:border-foreground/15"
      >
        <Search className="size-4" strokeWidth={1.5} />
        <span className="flex-1 truncate text-left">Search guests, reservations, units...</span>
        <kbd className="num rounded border border-border bg-hover px-1.5 text-[11px]">⌘K</kbd>
      </button>
      <div className="flex items-center justify-end gap-1">
        <Button variant="ghost" size="icon" aria-label="Notifications, 3 unread" className="relative">
          <Bell strokeWidth={1.5} />
          <span className="absolute right-2.5 top-2.5 size-1.5 rounded-full bg-accent ring-2 ring-background" />
        </Button>
        <UserMenu variant="avatar" />
      </div>
    </header>
  );
}
