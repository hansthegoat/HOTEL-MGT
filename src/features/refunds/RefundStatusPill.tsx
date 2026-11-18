import { CheckCircle2, Clock, Send, ThumbsDown, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { STATUS_WORDS, type RefundStatus } from "./rules";

const LOOK: Record<RefundStatus, { cls: string; icon: LucideIcon }> = {
  requested: { cls: "bg-[#fbf0dc] text-[var(--ochre-ink)]", icon: Clock },
  approved: { cls: "bg-[#e6eef8] text-[#1f4e8c]", icon: CheckCircle2 },
  sent: { cls: "bg-[#e6eef8] text-[#1f4e8c]", icon: Send },
  completed: { cls: "bg-[#e3f4ec] text-[var(--verd)]", icon: CheckCircle2 },
  rejected: { cls: "bg-hover text-muted-foreground", icon: ThumbsDown },
  failed: { cls: "bg-[#fbe6e6] text-[var(--danger)]", icon: TriangleAlert },
};

/** Icon plus word on a soft tone, like the payment status tag. */
export function RefundStatusPill({ status }: { status: RefundStatus }) {
  const { cls, icon: Icon } = LOOK[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold whitespace-nowrap", cls)}>
      <Icon className="size-3.5" strokeWidth={2.2} aria-hidden />
      {STATUS_WORDS[status]}
    </span>
  );
}
