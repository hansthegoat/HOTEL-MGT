import { cn } from "@/lib/utils";
import { KIND, kindOf } from "@/features/bookings/status";

type ReservationStatus =
  "Confirmed" | "Checked In" | "Checked Out" | "Pending Payment" | "No-show";

/** Soft tones, the same set the Bookings tags use. Calendar blocks read these. */
export const statusBlockTone: Record<ReservationStatus, string> = {
  Confirmed: `${KIND.booked.tone} border-transparent`,
  "Checked In": `${KIND.staying.tone} border-transparent`,
  "Checked Out": `${KIND.left.tone} border-transparent`,
  "Pending Payment": `${KIND.pending.tone} border-transparent`,
  "No-show": `${KIND.no_show.tone} border-transparent`,
};

/** Icon plus word, soft tone: the same look as the Bookings status tag. */
export function StatusPill({ status, className }: { status: ReservationStatus; className?: string }) {
  const k = KIND[kindOf(status === "Pending Payment" ? "pending" : status)];
  const Icon = k.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold whitespace-nowrap",
        k.tone,
        className,
      )}
    >
      <Icon className="size-3.5" strokeWidth={2.2} aria-hidden />
      {status}
    </span>
  );
}
