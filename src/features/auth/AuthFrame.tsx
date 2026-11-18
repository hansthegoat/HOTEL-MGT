import type { ReactNode } from "react";
import { Wordmark } from "@/components/shared/Wordmark";
import { PROPERTY_NAME } from "@/lib/utils";

/** Same look as the shared Input, taller (48px) for thumbs; 16px on phones so iOS does not zoom. */
export const authInputCls =
  "h-12 w-full rounded-lg border border-input bg-card px-3 text-base shadow-sm transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-subtle hover:border-foreground/25 focus-visible:outline-none focus-visible:border-[var(--shell)] focus-visible:ring-[3px] focus-visible:ring-[var(--shell)]/15 aria-[invalid=true]:border-danger md:text-[15px]";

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
        <p className="max-w-sm font-serif text-[32px] leading-[1.15] tracking-[-0.02em]">
          Stay Relaxed. Feel at Home.
        </p>
        <p className="text-[12px] text-muted-foreground">
          © {new Date().getFullYear()} {PROPERTY_NAME}. All rights reserved.
        </p>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[360px]">
          <Wordmark className="mb-10 flex text-[22px] md:hidden" />
          <h1 className="font-serif text-[28px] tracking-[-0.02em]">{title}</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
