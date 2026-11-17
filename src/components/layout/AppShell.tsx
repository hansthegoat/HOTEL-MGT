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
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const mobile = bp === "mobile";
  return (
    <TooltipProvider delayDuration={300}>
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
          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-[calc(56px+env(safe-area-inset-bottom)+24px)] md:px-6 md:py-7 lg:px-8">
            {children}
          </main>
        </div>
      </div>
      {mobile && <MobileNav moreOpen={moreOpen} setMoreOpen={setMoreOpen} />}
      <CommandMenu open={cmdOpen} onOpenChange={setCmdOpen} />
    </TooltipProvider>
  );
}
