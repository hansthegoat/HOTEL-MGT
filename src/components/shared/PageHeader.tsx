import type { ReactNode } from "react";

/**
 * Same heading on every screen: wide display cut, bold, a plain subtitle underneath, actions on the
 * right (they wrap under the title on phones). Put at most one primary (green) button in `actions`.
 */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-[26px] leading-tight font-bold tracking-[-0.02em] sm:text-[30px]">{title}</h1>
        {subtitle && <div className="mt-1 text-[15px] text-muted-foreground">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
