import { useEffect, useState, type ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { MobileNav } from "./MobileNav";
import { CommandMenu } from "./CommandMenu";
import { RouteProgress } from "./RouteProgress";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { TooltipProvider } from "@/components/ui/tooltip";

export function AppShell({ children }: { children: ReactNode }) {
  const bp = useBreakpoint();
  const [collapsed, setCollapsed] = useState(false);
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
      <div className="flex min-h-dvh w-full">
        {!mobile && (
          <Sidebar collapsed={bp === "tablet" || collapsed} canExpand={bp === "desktop"} onToggle={() => setCollapsed((c) => !c)} />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar mobile={mobile} onSearch={() => setCmdOpen(true)} onMenu={() => setMoreOpen(true)} />
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 pb-[calc(56px+env(safe-area-inset-bottom)+24px)] md:p-8">
            {children}
          </main>
        </div>
      </div>
      {mobile && <MobileNav moreOpen={moreOpen} setMoreOpen={setMoreOpen} />}
      <CommandMenu open={cmdOpen} onOpenChange={setCmdOpen} />
    </TooltipProvider>
  );
}
