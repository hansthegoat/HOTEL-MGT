import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Search, ChevronLeft } from "lucide-react";
import { staffNav, titleForPath } from "./nav";
import { Button } from "@/components/ui/button";
import { getStaff } from "@/lib/auth";

/** Phone header: Back on deeper pages, the page name, search. Tablets and PCs use TopNav. */
export function Topbar({ onSearch }: { onSearch: () => void; mobile?: boolean }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const title = titleForPath(path);
  const me = getStaff();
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
      <div className="min-w-0 flex-1 text-center">
        <h1 className="truncate font-display text-[18px] font-bold leading-tight">{title}</h1>
        {/* Who is signed in: first name and role, in words. Opens My account. */}
        <Link
          to="/account"
          className="mx-auto block max-w-full truncate text-[13px] leading-tight opacity-85 [-webkit-tap-highlight-color:transparent]"
        >
          {me.firstName} · {me.roles.join(" · ")}
        </Link>
      </div>
      <Button variant="ghost" size="icon" aria-label="Search" onClick={onSearch}>
        <Search strokeWidth={1.75} />
      </Button>
    </header>
  );
}
