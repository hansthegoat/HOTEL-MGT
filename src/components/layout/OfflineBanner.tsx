import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/use-online";
import { useQueueUsable } from "@/lib/offline/use-queue";

/** Screens whose work waits on the phone while there is no signal (src/lib/offline/queue.ts). */
const KEPT_ON_PHONE = /^\/(housekeeping\/(my-tasks|tasks)|maintenance\/new)(\/|$)/;
const here = () => (typeof window === "undefined" ? "" : window.location.pathname);

/** Stays on screen for as long as the connection is down. */
export function OfflineBanner() {
  const online = useOnline();
  const usable = useQueueUsable();
  const [path, setPath] = useState(here);
  // the banner sits outside the page, so it looks at the address now and then while offline
  useEffect(() => {
    if (online) return;
    setPath(here());
    const t = setInterval(() => setPath(here()), 1000);
    return () => clearInterval(t);
  }, [online]);
  if (online) return null;
  const kept = usable !== false && KEPT_ON_PHONE.test(path);
  return (
    <div
      role="alert"
      className="sticky top-0 z-[60] flex items-center justify-center gap-2 border-b border-warning/30 bg-[#fbf1e1] px-4 py-2.5 text-center text-[14px] font-semibold text-warning"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden />
      {kept ? "No signal. Your work is saved on this phone." : "No internet. Nothing is saved until it's back."}
    </div>
  );
}
