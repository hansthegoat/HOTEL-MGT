import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { PageTransition } from "@/components/motion/PageTransition";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Panel } from "@/components/dashboard/Dashboard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TextSwap } from "@/components/motion/TextSwap";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { friendlyError } from "@/lib/errors";
import { getServices, saveService } from "@/lib/api/extras";
import { cn, formatCedis } from "@/lib/utils";
import { CATEGORY_ICON, SERVICES_KEY } from "./AddExtraDialog";
import { EXTRA_CATEGORIES, MAX_PRICE, categoryLabel, type ExtraCategory, type Service } from "./extras-logic";

/** The owner's or manager's price list of extras. Nothing is deleted: an extra no longer sold is switched off. */
export function PriceListPage() {
  const q = useQuery({ queryKey: SERVICES_KEY, queryFn: getServices });
  const [editing, setEditing] = useState<Service | "new" | null>(null);
  const items = q.data ?? [];
  return (
    <PageTransition>
      <PageHeader
        title="Extras price list"
        subtitle="What reception can add to a guest's bill. A different price needs a reason, and you will see it."
        actions={
          <Button size="lg" onClick={() => setEditing("new")} disabled={q.data === null}>
            <Plus aria-hidden /> Add an extra
          </Button>
        }
      />
      {q.isError ? (
        <ErrorAlert message="Couldn't load the price list." onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="grid gap-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : q.data === null ? (
        <p className="rounded-xl bg-card px-5 py-4 ring-1 ring-border">
          The price list needs a database update. Ask the owner to apply <b>phase4_extras.sql</b>.
        </p>
      ) : (
        <div className="grid gap-5">
          {EXTRA_CATEGORIES.map((c) => {
            const list = items.filter((s) => s.category === c.value);
            if (!list.length) return null;
            return (
              <Panel key={c.value} title={c.label} icon={CATEGORY_ICON[c.value]}>
                <ul className="divide-y divide-border">
                  {list.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                      <span className="min-w-0">
                        <span className={cn("block text-[16px] font-bold", !s.active && "text-muted-foreground line-through")}>{s.name}</span>
                        <span className="num block text-[14px] text-muted-foreground">
                          {formatCedis(s.price)}
                          {!s.active && " · switched off"}
                        </span>
                      </span>
                      <Button variant="outline" onClick={() => setEditing(s)}>
                        <Pencil aria-hidden /> Change
                      </Button>
                    </li>
                  ))}
                </ul>
              </Panel>
            );
          })}
          {!items.length && (
            <p className="rounded-xl bg-card px-5 py-4 text-[15px] ring-1 ring-border">
              Nothing on the list yet. Add the extras the inn sells, such as bottled water, breakfast or laundry.
            </p>
          )}
        </div>
      )}
      <ServiceDialog editing={editing} onClose={() => setEditing(null)} />
    </PageTransition>
  );
}

function ServiceDialog({ editing, onClose }: { editing: Service | "new" | null; onClose: () => void }) {
  const open = editing !== null;
  const current = editing && editing !== "new" ? editing : null;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[480px]">
        {open && <ServiceForm key={current?.id ?? "new"} current={current} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ServiceForm({ current, onClose }: { current: Service | null; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [name, setName] = useState(current?.name ?? "");
  const [category, setCategory] = useState<ExtraCategory>(current?.category ?? "drinks");
  const [price, setPrice] = useState(current ? String(current.price) : "");
  const [active, setActive] = useState(current?.active ?? true);
  const [problem, setProblem] = useState<string>();
  const amount = Number(price.replace(/,/g, ""));
  const invalid =
    name.trim().length < 2 ? "Give it a short name." : !(amount > 0) || amount > MAX_PRICE ? "Type a price more than GH₵ 0." : null;

  const m = useMutation({
    mutationFn: () => saveService({ id: current?.id, name: name.trim(), category, price: amount, active }),
    retry: 0,
    onSuccess: () => {
      toast.success(current ? "Price list changed" : "Added to the price list", { description: `${name.trim()}, ${formatCedis(amount)}` });
      void qc.invalidateQueries({ queryKey: SERVICES_KEY });
      onClose();
    },
    onError: (e) => setProblem(friendlyError(e)),
  });

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return setProblem(invalid);
        setProblem(undefined);
        once((done) => m.mutate(undefined, { onSettled: done }));
      }}
    >
      <DialogHeader>
        <DialogTitle className="font-display text-[22px] font-bold">{current ? `Change ${current.name}` : "Add an extra"}</DialogTitle>
        <DialogDescription>Prices are in Ghana cedis. Bills already charged do not change.</DialogDescription>
      </DialogHeader>
      <div>
        <label htmlFor="svc-name" className="mb-1.5 block text-[14px] font-bold">
          Name
        </label>
        <Input id="svc-name" className="h-12 text-[16px] md:text-[16px]" maxLength={60} value={name} placeholder="e.g. Bottled water" onChange={(e) => setName(e.target.value)} />
      </div>
      <fieldset>
        <legend className="mb-1.5 block text-[14px] font-bold">Kind</legend>
        <div className="grid grid-cols-2 gap-2">
          {EXTRA_CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICON[c.value];
            return (
              <button
                key={c.value}
                type="button"
                aria-pressed={category === c.value}
                onClick={() => setCategory(c.value)}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3 text-left text-[14.5px] font-semibold hover:bg-hover",
                  category === c.value && "border-[var(--verd)] bg-[#e3f4ec] hover:bg-[#e3f4ec]",
                )}
              >
                <Icon className="size-4.5 shrink-0" aria-hidden /> {categoryLabel(c.value)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div>
        <label htmlFor="svc-price" className="mb-1.5 block text-[14px] font-bold">
          Price (GH₵)
        </label>
        <Input id="svc-price" inputMode="decimal" className="num h-12 text-[18px] md:text-[18px]" value={price} placeholder="e.g. 10" onChange={(e) => setPrice(e.target.value)} />
      </div>
      {current && (
        <button
          type="button"
          aria-pressed={!active}
          onClick={() => setActive(!active)}
          className={cn(
            "flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-left text-[14.5px] font-semibold hover:bg-hover",
            !active && "border-danger text-danger",
          )}
        >
          <Power className="size-4.5 shrink-0" aria-hidden />
          {active ? "On sale. Tap to switch it off." : "Switched off: reception cannot add it. Tap to switch it on."}
        </button>
      )}
      {problem && (
        <p role="alert" className="rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
          {problem}
        </p>
      )}
      <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
        <Button type="button" size="lg" variant="ghost" onClick={onClose} disabled={m.isPending}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={m.isPending || !online}>
          <TextSwap>{!online ? OFFLINE_REASON : m.isPending ? "Saving…" : "Save"}</TextSwap>
        </Button>
      </div>
    </form>
  );
}
