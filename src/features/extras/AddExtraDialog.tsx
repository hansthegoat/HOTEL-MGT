import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BedDouble, Car, Coffee, CookingPot, Minus, Plus, PlusCircle, Shirt, ShieldAlert, Sparkle, TriangleAlert, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TextSwap } from "@/components/motion/TextSwap";
import { Skeleton } from "@/components/shared/Skeleton";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { useShake } from "@/components/motion/useShake";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { friendlyError } from "@/lib/errors";
import { getServices, postExtraCharge } from "@/lib/api/extras";
import { cn, formatCedis } from "@/lib/utils";
import { safeRoles } from "@/features/guest-id/CheckInDialog";
import {
  EXTRA_CATEGORIES,
  MAX_QUANTITY,
  canAddExtra,
  categoryLabel,
  clampQuantity,
  draftAmount,
  draftProblem,
  isPriceOverride,
  readBack,
  type ExtraCategory,
  type ExtraDraft,
  type Service,
} from "./extras-logic";

export const CATEGORY_ICON: Record<ExtraCategory, LucideIcon> = {
  food: CookingPot,
  drinks: Coffee,
  laundry: Shirt,
  late_checkout: BedDouble,
  airport_pickup: Car,
  damage: TriangleAlert,
  other: Sparkle,
};

export const SERVICES_KEY = ["services"] as const;

export interface ExtraTarget {
  reservationId: string;
  guest: string;
  room: string;
  /** "Checked In" or "Checked Out" (status words from getReservations). */
  status: string;
}

type Step = "pick" | "details" | "confirm";

const label = "mb-1.5 block text-[14px] font-bold";

/** Add an extra to a staying guest's bill: tap a tile, set how many, read it back, save. */
export function AddExtraDialog({ open, target, onClose }: { open: boolean; target: ExtraTarget; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [shakeRef, shake] = useShake<HTMLDivElement>();
  const services = useQuery({ queryKey: SERVICES_KEY, queryFn: getServices, enabled: open, staleTime: 60_000 });
  const afterCheckout = target.status === "Checked Out";

  const [step, setStep] = useState<Step>("pick");
  const [draft, setDraft] = useState<ExtraDraft>({ service: null, name: "", quantity: 1, unitPrice: 0, reason: "" });
  const [priceText, setPriceText] = useState("");
  const [touched, setTouched] = useState(false);
  const [problem, setProblem] = useState<string>();
  const requestId = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!open) return;
    requestId.current = crypto.randomUUID();
    setStep("pick");
    setDraft({ service: null, name: "", quantity: 1, unitPrice: 0, reason: "" });
    setPriceText("");
    setTouched(false);
    setProblem(undefined);
  }, [open]);

  const groups = useMemo(() => {
    const active = (services.data ?? []).filter((s) => s.active);
    return EXTRA_CATEGORIES.map((c) => ({ ...c, items: active.filter((s) => s.category === c.value) })).filter((g) => g.items.length);
  }, [services.data]);

  const pick = (service: Service | null) => {
    setDraft({ service, name: "", quantity: 1, unitPrice: service?.price ?? 0, reason: "" });
    setPriceText(service ? String(service.price) : "");
    setTouched(false);
    setProblem(undefined);
    setStep("details");
  };

  const m = useMutation({
    mutationFn: () =>
      postExtraCharge({
        requestId: requestId.current,
        reservationId: target.reservationId,
        serviceId: draft.service?.id ?? null,
        name: draft.service ? null : draft.name.trim(),
        category: draft.service ? null : "other",
        quantity: draft.quantity,
        unitPrice: draft.unitPrice,
        reason: draft.reason.trim() || null,
      }),
    retry: 0,
    onSuccess: (r) => {
      toast.success(`Added to ${target.guest}'s bill`, {
        description: `${r.description}, ${formatCedis(Number(r.amount))}${r.flagged ? ". The owner will see the reason." : ""}`,
      });
      void qc.invalidateQueries({ queryKey: ["reservation", target.reservationId] });
      void qc.invalidateQueries({ queryKey: ["reservations"] });
      void qc.invalidateQueries({ queryKey: ["attention"] });
      onClose();
    },
    onError: (e) => {
      setProblem(friendlyError(e));
      shake();
    },
  });

  const allowed = canAddExtra(safeRoles(), target.status);
  const override = isPriceOverride(draft);
  const needsReason = override || afterCheckout;
  const issue = draftProblem(draft, afterCheckout);

  const toConfirm = () => {
    setTouched(true);
    if (issue) {
      setProblem(issue);
      shake();
      return;
    }
    setProblem(undefined);
    setStep("confirm");
  };

  const close = () => {
    if (!m.isPending) onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[560px]">
        <DialogHeader className="px-6 pt-6 pb-4">
          <p className="text-[13px] font-bold text-muted-foreground">
            {target.room} · {target.guest}
          </p>
          <DialogTitle className="font-display text-[22px] font-bold">
            {step === "pick" ? "Add an extra" : step === "details" ? "How many?" : "Check it, then add"}
          </DialogTitle>
          <DialogDescription className="sr-only">Add food, drinks, laundry or another extra to the guest's bill.</DialogDescription>
        </DialogHeader>

        <div key={step} ref={shakeRef} className="content-reveal px-6 pb-6">
          {!allowed ? (
            <p className="rounded-xl bg-hover px-4 py-3 text-[15px]">
              {afterCheckout ? "The guest has checked out. Only a manager can add an extra now." : "Extras are added while the guest is staying."}
            </p>
          ) : step === "pick" ? (
            <PickStep services={services} groups={groups} onPick={pick} afterCheckout={afterCheckout} />
          ) : step === "details" ? (
            <form
              className="space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                toConfirm();
              }}
            >
              {draft.service ? (
                <p className="font-display text-[24px] leading-tight font-bold">{draft.service.name}</p>
              ) : (
                <div>
                  <label htmlFor="ex-name" className={label}>
                    What is it?
                  </label>
                  <Input
                    id="ex-name"
                    className="h-12 text-[16px] md:text-[16px]"
                    placeholder="e.g. Phone charger"
                    maxLength={60}
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
              )}

              <div>
                <span id="ex-qty" className={label}>
                  How many?
                </span>
                <div className="flex items-center gap-3" role="group" aria-labelledby="ex-qty">
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    className="size-14 shrink-0 p-0"
                    aria-label="One less"
                    disabled={draft.quantity <= 1}
                    onClick={() => setDraft({ ...draft, quantity: clampQuantity(draft.quantity - 1) })}
                  >
                    <Minus className="size-6" aria-hidden />
                  </Button>
                  <b className="font-display num min-w-0 flex-1 text-center text-[36px] leading-none font-extrabold" aria-live="polite">
                    {draft.quantity}
                  </b>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    className="size-14 shrink-0 p-0"
                    aria-label="One more"
                    disabled={draft.quantity >= MAX_QUANTITY}
                    onClick={() => setDraft({ ...draft, quantity: clampQuantity(draft.quantity + 1) })}
                  >
                    <Plus className="size-6" aria-hidden />
                  </Button>
                </div>
              </div>

              <div>
                <label htmlFor="ex-price" className={label}>
                  Price for one (GH₵)
                </label>
                <Input
                  id="ex-price"
                  inputMode="decimal"
                  className="num h-12 text-[18px] md:text-[18px]"
                  value={priceText}
                  onChange={(e) => {
                    setPriceText(e.target.value);
                    setDraft({ ...draft, unitPrice: Number(e.target.value.replace(/,/g, "")) || 0 });
                  }}
                />
                {draft.service && (
                  <p className={cn("num mt-1.5 text-[13.5px]", override ? "font-semibold text-[var(--ochre-ink)]" : "text-muted-foreground")}>
                    List price {formatCedis(draft.service.price)}
                    {override && " — this is a different price"}
                  </p>
                )}
              </div>

              {needsReason && (
                <div className="space-y-2 rounded-xl border border-[var(--ochre-ink)]/40 bg-[#fbf0dc] px-4 py-3">
                  <p className="flex items-center gap-2 text-[14.5px] font-bold text-[var(--ochre-ink)]">
                    <ShieldAlert className="size-5" aria-hidden />
                    {afterCheckout
                      ? "Added after check-out: say why"
                      : draft.service
                        ? "Different price: say why"
                        : "Not on the price list: say why"}
                  </p>
                  <p className="text-[13.5px]">The owner will see this.</p>
                  <Textarea
                    aria-label="Reason"
                    maxLength={300}
                    value={draft.reason}
                    placeholder={afterCheckout ? "e.g. Broken glass found when cleaning" : "e.g. Regular guest, manager agreed half price"}
                    onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
                  />
                </div>
              )}

              <div className="flex items-baseline justify-between rounded-xl bg-hover px-4 py-3">
                <span className="text-[15px] font-semibold">Total</span>
                <b className="num text-[26px] font-extrabold">{formatCedis(draftAmount(draft))}</b>
              </div>

              {touched && problem && (
                <p role="alert" className="rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
                  {problem}
                </p>
              )}

              <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pt-1">
                <Button type="button" size="lg" variant="outline" onClick={() => setStep("pick")}>
                  <ArrowLeft aria-hidden /> Back
                </Button>
                <Button type="submit" size="lg">
                  Next
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="surface-brand rounded-xl px-5 py-4">
                <span className="block text-[13.5px] font-semibold text-muted-foreground">Add to the bill</span>
                <span className="font-display num block text-[36px] leading-tight font-extrabold tracking-[-0.02em]">
                  {formatCedis(draftAmount(draft))}
                </span>
                <span className="mt-1 block text-[16px] font-semibold break-words">{readBack(draft, target.room, target.guest)}</span>
              </div>
              {draft.reason.trim() && (
                <p className="text-[14.5px]">
                  <span className="text-muted-foreground">Reason: </span>&ldquo;{draft.reason.trim()}&rdquo;
                </p>
              )}
              {problem && (
                <p role="alert" className="rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
                  {problem}
                </p>
              )}
              <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
                <Button type="button" size="lg" variant="outline" onClick={() => setStep("details")} disabled={m.isPending}>
                  <ArrowLeft aria-hidden /> Back
                </Button>
                <Button
                  type="button"
                  size="lg"
                  disabled={m.isPending || !online}
                  onClick={() => once((done) => m.mutate(undefined, { onSettled: done }))}
                >
                  <TextSwap>{!online ? OFFLINE_REASON : m.isPending ? "Adding…" : "Add to bill"}</TextSwap>
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PickStep({
  services,
  groups,
  onPick,
  afterCheckout,
}: {
  services: { data: Service[] | null | undefined; isPending: boolean; isError: boolean; refetch: () => unknown };
  groups: { value: ExtraCategory; label: string; items: Service[] }[];
  onPick: (s: Service | null) => void;
  afterCheckout: boolean;
}) {
  if (services.isError) return <ErrorAlert message="Couldn't load the price list." onRetry={() => void services.refetch()} />;
  if (services.isPending)
    return (
      <div aria-hidden className="grid grid-cols-2 gap-2.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[76px] rounded-xl" />
        ))}
      </div>
    );
  if (services.data === null)
    return <p className="rounded-xl bg-hover px-4 py-3 text-[15px]">Extras need a database update. Ask the owner to apply the latest database changes.</p>;
  return (
    <div className="space-y-4">
      {afterCheckout && (
        <p className="flex items-start gap-2 rounded-xl bg-[#fbf0dc] px-4 py-3 text-[14.5px] font-semibold text-[var(--ochre-ink)]">
          <ShieldAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />
          The guest has checked out. You will be asked why.
        </p>
      )}
      {groups.length === 0 && (
        <p className="rounded-xl bg-hover px-4 py-3 text-[15px]">
          No price list yet. A manager adds it under <b>Extras price list</b>.
        </p>
      )}
      {groups.map((g) => {
        const Icon = CATEGORY_ICON[g.value];
        return (
          <section key={g.value} aria-label={g.label}>
            <h3 className="mb-2 flex items-center gap-1.5 text-[13.5px] font-bold text-muted-foreground">
              <Icon className="size-4" aria-hidden /> {g.label}
            </h3>
            <ul className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
              {g.items.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onPick(s)}
                    className="flex min-h-[72px] w-full cursor-pointer flex-col justify-center rounded-xl border border-border bg-card px-4 py-3 text-left transition-[border-color,background-color,transform] duration-150 ease-out hover:border-[var(--verd)] hover:bg-[#e3f4ec] active:scale-[0.98]"
                  >
                    <span className="block text-[16px] leading-tight font-bold break-words">{s.name}</span>
                    <span className="num mt-0.5 block text-[14px] font-semibold text-muted-foreground">{formatCedis(s.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <button
        type="button"
        onClick={() => onPick(null)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border bg-card px-4 py-3 text-left hover:bg-hover"
      >
        <PlusCircle className="size-5 shrink-0" aria-hidden />
        <span>
          <span className="block text-[15px] font-bold">Something else ({categoryLabel("other")})</span>
          <span className="block text-[13px] text-muted-foreground">Not on the list. You will be asked why.</span>
        </span>
      </button>
    </div>
  );
}

/** Outline "Add extra" button with its dialog. Shown only to people who may add one now. */
export function AddExtraButton({
  target,
  size = "default",
  className,
}: {
  target: ExtraTarget;
  size?: "default" | "sm" | "lg";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!canAddExtra(safeRoles(), target.status)) return null;
  return (
    <>
      <Button size={size} variant="outline" className={className} onClick={() => setOpen(true)}>
        <PlusCircle aria-hidden /> Add extra
      </Button>
      <AddExtraDialog open={open} target={target} onClose={() => setOpen(false)} />
    </>
  );
}
