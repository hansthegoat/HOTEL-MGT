import { WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/use-online";

/** Stays on screen for as long as the connection is down. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="alert"
      className="sticky top-0 z-[60] flex items-center justify-center gap-2 border-b border-warning/30 bg-[#fbf1e1] px-4 py-2.5 text-center text-[14px] font-semibold text-warning"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden />
      No internet. Nothing is saved until it's back.
    </div>
  );
}
