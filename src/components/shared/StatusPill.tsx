import { cn } from "@/lib/utils";
type ReservationStatus =
  "Confirmed" | "Checked In" | "Checked Out" | "Pending Payment" | "No-show";

const tone: Record<ReservationStatus, string> = {
  Confirmed: "bg-info/10 text-info border-info/20",
  "Checked In": "bg-success/10 text-success border-success/20",
  "Checked Out": "bg-foreground/[0.06] text-muted-foreground border-foreground/10",
  "Pending Payment": "bg-warning/10 text-warning border-warning/20",
  "No-show": "bg-danger/10 text-danger border-danger/20",
};

export const statusBlockTone = tone;

export function StatusPill({ status, className }: { status: ReservationStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center rounded-full border px-2 text-[12px] font-medium whitespace-nowrap",
        tone[status],
        className,
      )}
    >
      {status}
    </span>
  );
}
