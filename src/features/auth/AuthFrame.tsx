import type { ReactNode } from "react";
import { Wordmark } from "@/components/shared/Wordmark";
import { PROPERTY_NAME } from "@/lib/utils";

/** Same look as the shared Input, taller (48px) for thumbs; 16px on phones so iOS does not zoom. */
export const authInputCls =
  "h-12 w-full rounded-lg border border-input bg-card px-3 text-base shadow-xs transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-subtle hover:border-foreground/25 focus-visible:outline-none focus-visible:border-[var(--shell)] focus-visible:ring-[3px] focus-visible:ring-[var(--shell)]/15 aria-[invalid=true]:border-danger md:text-[15px]";

/** Shared two-column frame for the signed-out pages (sign in, forgot password, set password). */
export function AuthFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh md:grid-cols-[2fr_3fr]">
      <aside className="surface-brand hidden flex-col justify-between p-10 md:flex">
        <Wordmark className="text-[22px]" />
        <div>
          <p className="max-w-sm font-display text-[34px] leading-[1.1] font-bold tracking-[-0.02em]">Stay Relaxed. Feel at Home.</p>
          <p className="mt-3 max-w-sm text-[15px] text-muted-foreground">Bookings, front desk, rooms and payments in one place.</p>
        </div>
        <p className="text-[12px] text-muted-foreground">
          © {new Date().getFullYear()} {PROPERTY_NAME}. All rights reserved.
        </p>
      </aside>
      <main className="flex items-center justify-center px-5 py-12">
        <div className="page-enter w-full max-w-[400px] md:rounded-2xl md:bg-card md:p-8 md:shadow-md md:ring-1 md:ring-border">
          <Wordmark className="mb-10 flex text-[22px] md:hidden" />
          <h1 className="font-display text-[26px] leading-tight font-bold tracking-[-0.02em]">{title}</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">{subtitle}</p>
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}
