import { useEffect, useRef, useState } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Search, ChevronLeft } from "lucide-react";
import { staffNav, titleForPath } from "./nav";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/shared/Wordmark";
import { cn } from "@/lib/utils";

/**
 * Phone header (Apple's large-title pattern): a slim navy bar with the seal (or Back on deeper
 * pages) and search. The page shows its own large title once; the bar's small title fades in only
 * after that large title has scrolled up under the bar (or at once if the page has no h1).
 * Who is signed in lives in the Menu sheet. Tablets and PCs use the sidebar and PageBar.
 */
export function Topbar({ onSearch }: { onSearch: () => void; mobile?: boolean }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const title = titleForPath(path);
  // Main screens (anything in the menu) have no Back arrow; deeper pages do
  const isMainScreen = path === "/" || staffNav().some((item) => item.to === path);
  const bar = useRef<HTMLElement>(null);
  const [showTitle, setShowTitle] = useState(false);

  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const h1 = document.querySelector("#main h1");
      const barBottom = bar.current?.getBoundingClientRect().bottom ?? 0;
      setShowTitle(!h1 || h1.getBoundingClientRect().bottom <= barBottom);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    // Pages swap a skeleton for their heading after loading: look again once they settle
    const later = window.setTimeout(check, 700);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.clearTimeout(later);
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [path]);

  return (
    <header ref={bar} className="surface-brand sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
      <div className="relative flex h-11 items-center justify-between px-1">
        {isMainScreen ? (
          <Link to="/" aria-label="Overview" className="grid size-11 place-items-center rounded-full active:opacity-70">
            <BrandMark className="size-8" />
          </Link>
        ) : (
          <Button variant="ghost" size="icon" className="size-11" aria-label="Back" onClick={() => router.history.back()}>
            <ChevronLeft className="size-6" strokeWidth={2} />
          </Button>
        )}
        <p
          aria-hidden={!showTitle}
          className={cn(
            "pointer-events-none absolute inset-x-14 truncate text-center font-display text-[17px] font-semibold transition-opacity duration-200",
            showTitle ? "opacity-100" : "opacity-0",
          )}
        >
          {title}
        </p>
        <Button variant="ghost" size="icon" className="size-11" aria-label="Search" onClick={onSearch}>
          <Search className="size-[22px]" strokeWidth={2} />
        </Button>
      </div>
    </header>
  );
}
