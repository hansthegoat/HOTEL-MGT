import type { ReactNode } from "react";
import { BrandMark } from "@/components/shared/Wordmark";
import { cn } from "@/lib/utils";

/** Big, plain buttons for system pages. Green = go, quiet = the other way out. */
export const systemButton =
  "inline-flex min-h-14 w-full items-center justify-center rounded-xl px-6 text-base font-semibold transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--ring-on-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-shell motion-reduce:transition-none sm:w-auto sm:min-w-44";
export const systemPrimary = cn(systemButton, "bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]");
export const systemQuiet = cn(systemButton, "border border-white/25 text-white hover:bg-hover");

/**
 * Navy and gold frame shared by the 404, error and access-denied pages.
 * `inline` sits inside the app shell as a card; otherwise it fills the screen.
 */
export function SystemPage({
  title,
  children,
  actions,
  code,
  inline = false,
}: {
  title: string;
  children?: ReactNode;
  actions: ReactNode;
  code?: string;
  inline?: boolean;
}) {
  return (
    <div
      className={cn(
        "surface-brand flex items-center justify-center px-5",
        inline
          ? "mx-auto my-4 max-w-xl rounded-2xl py-12 md:py-16"
          : "min-h-dvh py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]",
      )}
    >
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <BrandMark className="size-16" />
        <span className="mt-5 h-[3px] w-12 rounded-full bg-ochre" aria-hidden />
        <h1 className="font-display mt-5 text-[28px] font-bold leading-tight text-balance">{title}</h1>
        {children && <p className="mt-3 text-[17px] leading-relaxed text-muted-foreground text-pretty">{children}</p>}
        <div className="mt-8 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row">{actions}</div>
        {code && (
          <p className="mt-8 text-sm text-subtle">
            Error code for your manager: <span className="font-mono font-semibold tracking-wide text-foreground">{code}</span>
          </p>
        )}
      </div>
    </div>
  );
}
