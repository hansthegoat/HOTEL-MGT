import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Nothing here yet: a quiet outlined slot with the icon, a plain title, one line of help and an
 * optional button. Outlined, not a card, so it sits inside a panel without nesting cards.
 */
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
    <div className="content-reveal flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-input px-6 py-10 text-center">
      <span className="mb-1 grid size-11 place-items-center rounded-xl bg-card text-muted-foreground shadow-xs ring-1 ring-border">
        <Icon className="size-5" strokeWidth={1.9} aria-hidden />
      </span>
      <p className="text-[16px] font-semibold">{title}</p>
      {description && <p className="max-w-sm text-[14.5px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
