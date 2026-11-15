import { cn, PROPERTY_NAME } from "@/lib/utils";

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-serif tracking-[0.04em] text-foreground", className)}>{PROPERTY_NAME}</span>
  );
}
