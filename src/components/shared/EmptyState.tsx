import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Nothing here yet: soft icon tile, plain title, one line of help, and an optional button. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-card px-6 py-12 text-center shadow-sm ring-1 ring-border">
      <span className="grid size-14 place-items-center rounded-2xl bg-[#e7ecfc] text-[var(--guest)]">
        <Icon className="size-7" strokeWidth={1.9} aria-hidden />
      </span>
      <p className="text-[17px] font-semibold">{title}</p>
      {description && <p className="max-w-sm text-[15px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
