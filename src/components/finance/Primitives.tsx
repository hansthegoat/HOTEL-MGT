import type { ReactNode } from "react";
import { Copy, Lock, Smartphone, CreditCard, Building, Banknote, Landmark, ShieldCheck, CheckCircle2, Clock, XCircle, Circle } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/shared/Skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { cn, formatCurrency } from "@/lib/utils";
type Method = "MoMo" | "Card" | "Bank Transfer";
interface Trail {
  text: string;
  /** When it happened, if the system recorded it. */
  at?: string | undefined;
  /** Who or how, if known. */
  note?: string | undefined;
  /** Not happened yet. */
  pending?: boolean | undefined;
}
import { OperationalPill } from "@/components/operations/Primitives";
const PAY_GOOD = ["Confirmed", "Paid", "Completed", "Issued", "Matched", "Approved"];
const PAY_WAIT = ["Pending", "Pending Verification", "Pending Approval", "Processing", "Viewed"];
const PAY_BAD = [
  "Failed",
  "Amount mismatch",
  "Reference mismatch",
  "Missing in HMS",
  "Missing in provider",
  "Method mismatch",
];

/** Icon plus word on a soft tone, like the Bookings status tag. */
export function PaymentStatusPill({ status }: { status: string }) {
  const [tone, Icon] = PAY_GOOD.includes(status)
    ? ["bg-[#e3f4ec] text-[var(--verd)]", CheckCircle2]
    : PAY_WAIT.includes(status)
      ? ["bg-[#fbf0dc] text-[var(--ochre-ink)]", Clock]
      : PAY_BAD.includes(status)
        ? ["bg-[#fbe6e6] text-[var(--danger)]", XCircle]
        : ["bg-hover text-muted-foreground", Circle];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold",
        tone,
      )}
    >
      <Icon className="size-3.5" strokeWidth={2.2} aria-hidden />
      {status === "Pending Verification" ? "Waiting to be confirmed" : status}
    </span>
  );
}

/** How it was paid: icon and word together, never colour alone. */
export function MethodTag({ method, className }: { method: string; className?: string }) {
  const Icon = method === "Cash" ? Banknote : method === "MoMo" ? Smartphone : method === "Card" ? CreditCard : Landmark;
  return (
    <span className={cn("inline-flex items-center gap-2 text-[15px] font-semibold", className)}>
      <Icon className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      {method === "Bank Transfer" ? "Bank" : method === "MoMo" ? "Mobile money" : method}
    </span>
  );
}
export function AmountDisplay({
  amount,
  negative = false,
  method,
  large = false,
}: {
  amount: number;
  negative?: boolean;
  method?: Method;
  large?: boolean;
}) {
  const Icon = method === "MoMo" ? Smartphone : method === "Card" ? CreditCard : Building;
  return (
    <span
      className={cn(
        "num inline-flex items-center gap-2 whitespace-nowrap",
        negative && "text-success",
        large && "text-[32px] leading-tight",
      )}
    >
      {method && <Icon className="size-4 text-muted-foreground" strokeWidth={1.5} />}
      {negative ? "−" : ""}
      {formatCurrency(Math.abs(amount))}
    </span>
  );
}
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied", { duration: 1200 });
  } catch {
    toast.error("Could not copy. Please select the reference.");
  }
}
export function CopyReference({ value }: { value: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          className="num h-auto min-h-9 max-w-full justify-start px-0 font-normal"
          onClick={() => copyText(value)}
          aria-label={`Copy ${value}`}
        >
          <span className="max-w-[210px] truncate">{value}</span>
          <Copy className="size-3 text-muted-foreground" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{value}</TooltipContent>
    </Tooltip>
  );
}
export function MaskedAccount({ value, copy = false }: { value: string; copy?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Lock className="size-3.5 text-muted-foreground" strokeWidth={1.5} />
      <span className="num">{value}</span>
      {copy && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy beneficiary"
          onClick={() => copyText(value)}
        >
          <Copy />
        </Button>
      )}
    </span>
  );
}
export function ApprovalBadge({ status }: { status: string }) {
  return <PaymentStatusPill status={status} />;
}
export function PaymentTimeline({ events }: { events: Trail[] }) {
  return (
    <ol className="ml-1 space-y-5 border-l border-border pl-5">
      {events.map((e, i) => (
        <li className="relative" key={`${e.text}-${i}`}>
          <span
            className={cn(
              "absolute -left-[25px] top-1.5 size-2 rounded-full",
              e.pending ? "bg-border" : "bg-[var(--verd)]",
            )}
          />
          <p className={cn("text-[14px]", e.pending && "text-muted-foreground")}>{e.text}</p>
          {(e.at || e.note) && (
            <p className="mt-1 text-[13px] text-muted-foreground">
              {e.at && <time className="num">{format(new Date(e.at), "d MMM · HH:mm")}</time>}
              {e.at && e.note && " · "}
              {e.note}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="label-caps">{k}</dt>
          <dd className="mt-1 break-words text-[13px]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function FinanceSkeleton({
  detail = false,
  rows = 10,
}: {
  detail?: boolean;
  rows?: number;
}) {
  return detail ? (
    <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
      <div>
        <Skeleton className="h-[240px]" />
        <Skeleton className="mt-6 h-[320px]" />
        <Skeleton className="mt-6 h-[170px]" />
      </div>
      <div>
        <Skeleton className="h-[180px]" />
        <Skeleton className="mt-6 h-[160px]" />
      </div>
    </div>
  ) : (
    <div className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
      <div className="h-11 bg-hover" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-[68px] items-center gap-6 border-t border-border px-4">
          {Array.from({ length: 6 }, (_, j) => (
            <Skeleton key={j} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}
export function FinanceEmpty({
  filtered = false,
  title = "No payments in this range",
  clear,
}: {
  filtered?: boolean;
  title?: string;
  clear?: () => void;
}) {
  return (
    <EmptyState
      icon={ShieldCheck}
      title={filtered ? "No records match these filters" : title}
      action={
        filtered && clear ? (
          <Button variant="ghost" onClick={clear}>
            Clear filters
          </Button>
        ) : undefined
      }
    />
  );
}
export function DisabledAction({ children, tip }: { children: ReactNode; tip: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0}>{children}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{tip}</TooltipContent>
    </Tooltip>
  );
}
export { OperationalPill };
