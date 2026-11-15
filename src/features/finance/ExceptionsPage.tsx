import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldCheck, AlertTriangle } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { api } from "@/lib/mock-data";
import { reconcile, ownerFinance } from "@/lib/finance";
import { useFinance, useFinanceAction } from "./use-finance";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Segments, Field } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  PaymentStatusPill,
  CopyReference,
  FinanceSkeleton,
  FinanceEmpty,
} from "@/components/finance/Primitives";
export function ExceptionsPage() {
  const q = useFinance();
  const a = useFinanceAction();
  const role = getStaff().role;
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const rows =
    q.data?.exceptions.filter(
      (e) => e.status !== "Resolved" && (filter === "All" || e.type === filter),
    ) ?? [];
  const ex = q.data?.exceptions.find((e) => e.id === selected);
  const p = q.data?.payments.find((p) => p.id === ex?.paymentId);
  const m = q.data?.matches.find((m) => m.paymentId === ex?.paymentId);
  return (
    <>
      <PageHeader
        title="Payment exceptions"
        subtitle={<span className="num">{rows.length} · Requires review</span>}
      />
      <div className="mb-5 overflow-x-auto">
        <Segments
          label="Exception type"
          values={[
            "All",
            "Unmatched",
            "Delayed",
            "Amount mismatch",
            "Duplicate",
            "Provider failure",
            "Manual override",
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      {q.isError ? (
        <ErrorAlert message="Exceptions could not be loaded." onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <FinanceSkeleton rows={3} />
      ) : rows.length === 0 ? (
        <FinanceEmpty
          title="No exceptions — all payments are matched and verified"
          filtered={filter !== "All"}
          clear={() => setFilter("All")}
        />
      ) : (
        <div className="space-y-3">
          {rows.map((e) => (
            <article
              key={e.id}
              className="rounded-lg border border-border border-l-2 border-l-warning bg-card p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="size-4 text-warning" />
                    <PaymentStatusPill status={e.severity} />
                    <h2 className="text-sm font-medium">{e.type}</h2>
                  </div>
                  <p className="mt-3 max-w-[660px] text-[13px]">{e.description}</p>
                  <div className="mt-3 flex gap-3 text-xs">
                    <Link
                      to="/finance/payments/$id"
                      params={{ id: e.paymentId }}
                      className="num text-accent"
                    >
                      {e.paymentId}
                    </Link>
                    <PaymentStatusPill status={e.status} />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      setSelected(e.id);
                      setReason("");
                    }}
                  >
                    Resolve
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSelected(e.id);
                      setReason("");
                    }}
                  >
                    Investigate
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected("")}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Resolve exception</SheetTitle>
            <SheetDescription>{ex?.description}</SheetDescription>
          </SheetHeader>
          {p && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="label-caps">HMS</p>
                  <AmountDisplay amount={p.amount} />
                  <CopyReference value={p.reference} />
                </div>
                <div>
                  <p className="label-caps">Provider</p>
                  <AmountDisplay amount={m?.providerAmount ?? 0} />
                  <CopyReference value={m?.providerReference ?? "Unknown"} />
                </div>
              </div>
              {p.amount > 500 && !ownerFinance(role) && (
                <p className="text-warning">Requires owner review above GHS 500.</p>
              )}
              <Field label="Resolution reason">
                <Textarea
                  aria-label="Exception reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  minLength={10}
                />
              </Field>
              <Button
                disabled={reason.trim().length < 10 || a.busy}
                onClick={() =>
                  a.run(
                    () => reconcile(p.id, "Investigate", reason, role),
                    "Investigation recorded",
                    () => setSelected(""),
                  )
                }
              >
                Investigate
              </Button>
              <Button
                variant="outline"
                disabled={a.busy || reason.trim().length < 10}
                onClick={() =>
                  a.run(
                    () => api.finance.recheck(p.id, role),
                    "Checking provider — resolution requires verified gateway event",
                    () => setSelected(""),
                  )
                }
              >
                <ShieldCheck />
                Recheck verified provider
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
