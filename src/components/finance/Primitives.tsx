import type { ReactNode } from "react";
import { Copy, Lock, Smartphone, CreditCard, Building, ShieldCheck } from "lucide-react";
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
  at: string;
  actor: string;
}
import { OperationalPill } from "@/components/operations/Primitives";
export function PaymentStatusPill({ status }: { status: string }) {
  const tone = ["Confirmed", "Paid", "Completed", "Issued", "Matched", "Approved"].includes(status)
    ? "bg-success/10 text-success border-success/20"
    : ["Pending", "Pending Verification", "Pending Approval", "Processing", "Viewed"].includes(
          status,
        )
      ? "bg-warning/10 text-warning border-warning/20"
      : [
            "Failed",
            "Amount mismatch",
            "Reference mismatch",
            "Missing in HMS",
            "Missing in provider",
            "Method mismatch",
          ].includes(status)
        ? "bg-danger/10 text-danger border-danger/20"
        : "bg-hover text-muted-foreground border-border";
  return (
    <span
      className={cn(
        "inline-flex min-h-[22px] items-center whitespace-nowrap rounded-full border px-2 text-xs font-medium",
        tone,
      )}
    >
      {status}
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
          <span className="absolute -left-[25px] top-1.5 size-2 rounded-full bg-accent" />
          <p className="text-[13px]">{e.text}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            <time className="num">{format(new Date(e.at), "d MMM · HH:mm:ss")}</time> · {e.actor}
          </p>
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
    <div className="overflow-hidden rounded-lg border border-border">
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
