import { useEffect, useState, type ReactNode } from "react";
import { Sidebar, PageBar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { MobileNav } from "./MobileNav";
import { CommandMenu } from "./CommandMenu";
import { RouteProgress } from "./RouteProgress";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { TooltipProvider } from "@/components/ui/tooltip";

export function AppShell({ children }: { children: ReactNode }) {
  const bp = useBreakpoint();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    // iOS Safari only applies :active (the instant press highlight) once a touch listener exists
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("touchstart", noop);
    };
  }, []);

  const mobile = bp === "mobile";
  return (
    <TooltipProvider delayDuration={300}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-shell focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-white focus:ring-2 focus:ring-[#e7c27e]"
      >
        Skip to main content
      </a>
      <RouteProgress />
      {/* Tablet and PC: navy sidebar + search bar. Phone: compact header + bottom tabs. */}
      <div className="flex min-h-dvh w-full">
        {!mobile && <Sidebar compact={bp === "tablet"} />}
        <div className="flex min-w-0 flex-1 flex-col">
          {mobile ? (
            <Topbar mobile onSearch={() => setCmdOpen(true)} />
          ) : (
            <PageBar onSearch={() => setCmdOpen(true)} />
          )}
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-4 pb-[calc(56px+env(safe-area-inset-bottom)+24px)] md:px-6 md:py-7 lg:px-8">
            {children}
          </main>
        </div>
      </div>
      {mobile && <MobileNav moreOpen={moreOpen} setMoreOpen={setMoreOpen} />}
      <CommandMenu open={cmdOpen} onOpenChange={setCmdOpen} />
    </TooltipProvider>
  );
}
