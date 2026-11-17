import { useState, type ReactNode } from "react";
import { BanknoteArrowDown, CheckCircle2, Coins, Minus, Plus, TriangleAlert, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { cn } from "@/lib/utils";
import {
  DENOMINATIONS,
  lineTotalPesewas,
  pesewasToCedis,
  toCount,
  totalPesewas,
  type Counts,
} from "@/lib/cash-count";

const money = new Intl.NumberFormat("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "GH₵ 1,234.50" */
export const cedis = (n: number) => `GH₵ ${money.format(n)}`;

/** Short, plain word for a count difference. Never colour alone: icon and word every time. */
export function DifferenceTag({ difference, size = "md" }: { difference: number | null; size?: "md" | "lg" }) {
  if (difference === null) return <span className="text-[13px] text-muted-foreground">Not counted yet</span>;
  const cls = size === "lg" ? "px-3.5 py-1.5 text-[15px]" : "px-2.5 py-1 text-[12.5px]";
  if (Math.abs(difference) < 0.005)
    return (
      <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-[#e3f4ec] font-bold whitespace-nowrap text-[var(--verd)]", cls)}>
        <CheckCircle2 className="size-4" aria-hidden /> Exact
      </span>
    );
  if (difference < 0)
    return (
      <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-[#fbe6e6] font-bold whitespace-nowrap text-[var(--danger)]", cls)}>
        <TriangleAlert className="size-4" aria-hidden /> Short {cedis(Math.abs(difference))}
      </span>
    );
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-[#fbf0dc] font-bold whitespace-nowrap text-[var(--ochre-ink)]", cls)}>
      <TriangleAlert className="size-4" aria-hidden /> Over {cedis(difference)}
    </span>
  );
}

/** Shown on both screens until the owner applies the database script. */
export function NotSwitchedOn() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl bg-card px-6 py-12 text-center shadow-sm ring-1 ring-border">
      <span className="grid size-16 place-items-center rounded-2xl bg-[#fbf0dc] text-[var(--ochre-ink)]">
        <Wallet className="size-8" strokeWidth={1.8} aria-hidden />
      </span>
      <h2 className="font-display text-[22px] font-bold">Cash shifts are not switched on yet</h2>
      <p className="text-[15px] text-muted-foreground">
        Nothing is wrong with your account. The owner needs to turn this feature on first. Until then, take cash as usual and tell the manager.
      </p>
    </div>
  );
}

/**
 * Count notes and coins by denomination. Each row is one tap target group: minus, a number
 * you can type (16px so phones do not zoom), plus. The total is always visible and sticky.
 */
export function CashCounter({
  counts,
  other,
  onCounts,
  onOther,
  idPrefix,
}: {
  counts: Counts;
  other: string;
  onCounts: (c: Counts) => void;
  onOther: (v: string) => void;
  idPrefix: string;
}) {
  const set = (key: string, n: number) => onCounts({ ...counts, [key]: n === 0 ? "" : String(Math.min(n, 100000)) });
  const group = (kind: "note" | "coin", title: string, Icon: typeof Coins) => (
    <fieldset className="min-w-0">
      <legend className="mb-2 flex items-center gap-2 text-[14px] font-bold text-muted-foreground">
        <Icon className="size-4" aria-hidden /> {title}
      </legend>
      <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card ring-1 ring-border">
        {DENOMINATIONS.filter((d) => d.kind === kind).map((d) => {
          const n = toCount(counts[d.key]);
          const id = `${idPrefix}-${d.key}`;
          return (
            <li key={d.key} className="flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
              <label htmlFor={id} className="min-w-0 flex-1 text-[16px] leading-tight font-bold">
                {d.label}
                <span className="num mt-0.5 block h-4 text-[13px] font-normal text-muted-foreground">
                  {n > 0 ? cedis(pesewasToCedis(lineTotalPesewas(d, n))) : ""}
                </span>
              </label>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`One less ${d.label}`}
                  disabled={n === 0}
                  onClick={() => set(d.key, n - 1)}
                  className="grid size-12 place-items-center rounded-xl bg-hover text-foreground transition-[transform,opacity] duration-150 ease-out active:scale-95 disabled:opacity-35"
                >
                  <Minus className="size-5" aria-hidden />
                </button>
                <input
                  id={id}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  placeholder="0"
                  value={counts[d.key] === undefined ? "" : String(counts[d.key])}
                  onChange={(e) => onCounts({ ...counts, [d.key]: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  className="num h-12 w-14 rounded-xl sm:w-16 border border-border bg-background text-center text-[18px] font-bold outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                />
                <button
                  type="button"
                  aria-label={`One more ${d.label}`}
                  onClick={() => set(d.key, n + 1)}
                  className="grid size-12 place-items-center rounded-xl bg-[#131a2c] text-white transition-transform duration-150 ease-out active:scale-95"
                >
                  <Plus className="size-5" aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
  return (
    <div className="grid gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {group("note", "Notes", BanknoteArrowDown)}
        {group("coin", "Coins", Coins)}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-other`} className="mb-1.5 block text-[14px] font-bold text-muted-foreground">
          Anything else (in cedis, for example 3.50)
        </label>
        <input
          id={`${idPrefix}-other`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={other}
          onChange={(e) => onOther(e.target.value.replace(/[^0-9.]/g, "").slice(0, 10))}
          className="num h-12 w-full rounded-xl border border-border bg-card px-4 text-[18px] font-bold outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:max-w-48"
        />
      </div>
    </div>
  );
}

/** Big running total under the counter: the number the read-back will repeat. */
export function CountTotal({ pesewas, label, children }: { pesewas: number; label: string; children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-10 mt-5 rounded-2xl bg-[#131a2c] p-4 text-white shadow-lg ring-1 ring-black/10 lg:bottom-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <p className="text-[13.5px] font-semibold text-[#a9b1c7]">{label}</p>
          <p className="font-display num text-[34px] leading-tight font-extrabold tracking-[-0.02em]">
            {cedis(pesewasToCedis(pesewas))}
          </p>
        </div>
        <div className="w-full sm:w-auto">{children}</div>
      </div>
    </div>
  );
}

/** "You counted GH₵ X. Close the shift?" with a plain Yes / Go back. Money never moves without it. */
export function ReadBackDialog({
  open,
  title,
  sentence,
  amount,
  confirmLabel,
  pendingLabel,
  pending,
  offline = false,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  sentence: string;
  amount: number;
  confirmLabel: string;
  pendingLabel: string;
  pending: boolean;
  offline?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onCancel()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">{title}</DialogTitle>
          <DialogDescription>{sentence}</DialogDescription>
        </DialogHeader>
        <div className="surface-brand mx-6 mt-5 rounded-xl px-5 py-4">
          <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-muted-foreground">
            <Coins className="size-4" aria-hidden /> You counted
          </span>
          <span className="font-display num block text-[44px] leading-tight font-extrabold tracking-[-0.02em]">
            {cedis(amount)}
          </span>
        </div>
        {error && (
          <p role="alert" className="mx-6 mt-3 rounded-lg bg-[#fbe6e6] px-3 py-2 text-[14px] font-semibold text-[var(--danger)]">
            {error}
          </p>
        )}
        <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 p-6">
          <Button type="button" size="lg" variant="outline" onClick={onCancel} disabled={pending}>
            Go back
          </Button>
          <Button type="button" size="lg" onClick={onConfirm} disabled={pending || offline}>
            <TextSwap>{offline ? "No internet" : pending ? pendingLabel : confirmLabel}</TextSwap>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Small hook: the counter's state plus its total in pesewas. */
export function useCounter() {
  const [counts, setCounts] = useState<Counts>({});
  const [other, setOther] = useState("");
  const total = totalPesewas(counts, other);
  const reset = () => {
    setCounts({});
    setOther("");
  };
  return { counts, setCounts, other, setOther, total, reset };
}
