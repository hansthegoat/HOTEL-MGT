import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({ icon: Icon, title, action }: { icon: LucideIcon; title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
      <Icon className="size-6 text-muted-foreground" strokeWidth={1.5} />
      <p className="text-[14px] text-muted-foreground">{title}</p>
      {action}
    </div>
  );
}
