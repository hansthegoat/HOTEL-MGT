import type { ReactNode } from "react";

/** Same heading as Overview, Today and Bookings: wide display cut, bold, plain subtitle underneath. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
      <div className="min-w-0">
        <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">{title}</h1>
        {subtitle && <div className="mt-1 text-[16px] text-muted-foreground">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
