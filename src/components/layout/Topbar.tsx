import { useRouter, useRouterState } from "@tanstack/react-router";
import { Search, ChevronLeft } from "lucide-react";
import { staffNav, titleForPath } from "./nav";
import { Button } from "@/components/ui/button";

/** Phone header: Back on deeper pages, the page name, search. Tablets and PCs use TopNav. */
export function Topbar({ onSearch }: { onSearch: () => void; mobile?: boolean }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const title = titleForPath(path);
  // Main screens (anything in the menu) have no Back arrow; deeper pages do
  const isMainScreen = path === "/" || staffNav().some((item) => item.to === path);

  return (
    <header className="surface-brand sticky top-0 z-20 flex h-14 items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
      {isMainScreen ? (
        <span className="w-10" />
      ) : (
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => router.history.back()}>
          <ChevronLeft strokeWidth={1.75} />
        </Button>
      )}
      <h1 className="flex-1 truncate text-center font-display text-[18px] font-bold">{title}</h1>
      <Button variant="ghost" size="icon" aria-label="Search" onClick={onSearch}>
        <Search strokeWidth={1.75} />
      </Button>
    </header>
  );
}
