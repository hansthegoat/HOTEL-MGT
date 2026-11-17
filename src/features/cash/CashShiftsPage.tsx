import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { CheckCircle2, ChevronRight, ClipboardCheck, Clock, TriangleAlert, Wallet } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { StatCard } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getStaff } from "@/lib/auth";
import {
  cashShiftError,
  cashShiftsNotSwitchedOn,
  getCashShifts,
  getShiftPayments,
  reviewCashShift,
  type CashShift,
} from "@/lib/api/cash-shifts";
import { useOnline } from "@/hooks/use-online";
import { cn } from "@/lib/utils";
import { DifferenceTag, NotSwitchedOn, cedis } from "./cash-ui";

const KEY = ["cash", "shifts"] as const;
const noRetryIfOff = (n: number, err: unknown) => !cashShiftsNotSwitchedOn(err) && n < 1;

const needsLook = (s: CashShift) => s.status === "closed";

function StatusPill({ status }: { status: CashShift["status"] }) {
  const map = {
    open: ["Open now", "bg-[#e7ecfc] text-[var(--guest)]"],
    closed: ["Waiting for review", "bg-[#efe9fa] text-[var(--sand)]"],
    reviewed: ["Reviewed", "bg-[#e3f4ec] text-[var(--verd)]"],
  } as const;
  const [word, cls] = map[status];
  return <span className={cn("inline-flex rounded-full px-2.5 py-1 text-[12.5px] font-bold whitespace-nowrap", cls)}>{word}</span>;
}

/** Owner, manager, finance: every cash shift, differences first, then review with a note. */
export function CashShiftsPage() {
  const q = useQuery({ queryKey: KEY, queryFn: getCashShifts, retry: noRetryIfOff });
  const [tab, setTab] = useState<"review" | "all">("review");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const shifts = q.data ?? [];
  const waiting = shifts.filter(needsLook);
  const attention = waiting.filter((s) => s.needsAttention);
  const open = shifts.filter((s) => s.status === "open");
  const shown = tab === "review" ? waiting : shifts;
  const selected = shifts.find((s) => s.id === selectedId) ?? null;

  const heading = (
    <div className="mb-6 md:mb-8">
      <h1 className="font-display text-[28px] leading-tight font-bold tracking-[-0.02em] md:text-[32px]">Cash shifts</h1>
      <p className="mt-1 text-[15px] text-muted-foreground">Every drawer, counted blind and checked by someone else.</p>
    </div>
  );

  if (q.isError && cashShiftsNotSwitchedOn(q.error))
    return (
      <PageTransition>
        {heading}
        <NotSwitchedOn />
      </PageTransition>
    );

  return (
    <PageTransition>
      {heading}
      {q.isPending ? (
        <div className="grid gap-4" aria-hidden>
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : q.isError ? (
        <ErrorAlert message={cashShiftError(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="grid gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard icon={TriangleAlert} tone={attention.length ? "red" : "green"} value={attention.length} label="need a close look" note={attention.length ? "Big difference" : "Nothing worrying"} noteTone={attention.length ? "bad" : "good"} />
            <StatCard icon={ClipboardCheck} tone="purple" value={waiting.length} label="waiting for review" />
            <StatCard icon={Clock} tone="blue" value={open.length} label={open.length === 1 ? "drawer open now" : "drawers open now"} />
          </div>

          <div role="tablist" aria-label="Which shifts" className="flex gap-2">
            {(
              [
                ["review", `To review (${waiting.length})`],
                ["all", "All shifts"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  "min-h-11 rounded-full px-4 text-[15px] font-bold transition-colors duration-150",
                  tab === id ? "bg-[#131a2c] text-white" : "bg-card text-muted-foreground ring-1 ring-border hover:bg-hover",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div className="rounded-2xl bg-card shadow-sm ring-1 ring-border">
              <EmptyState icon={Wallet} title={tab === "review" ? "Nothing waiting. Every closed shift has been reviewed." : "No cash shifts yet."} />
            </div>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
              {shown.map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => setSelectedId(s.id)}
                    className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-hover sm:grid-cols-[1.2fr_1fr_1fr_17rem_auto] sm:px-5"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[16px] font-bold">{s.openedByName}</span>
                      <span className="num block text-[13.5px] text-muted-foreground">
                        {format(new Date(s.openedAt), "EEE d MMM, HH:mm")}
                        {s.closedAt ? ` to ${format(new Date(s.closedAt), "HH:mm")}` : ""}
                      </span>
                    </span>
                    <span className="hidden text-[14px] sm:block">
                      <span className="block text-muted-foreground">Counted</span>
                      <span className="num font-bold">{s.counted === null ? "-" : cedis(s.counted)}</span>
                    </span>
                    <span className="hidden text-[14px] sm:block">
                      <span className="block text-muted-foreground">Should be</span>
                      <span className="num font-bold">{s.expected === null ? "-" : cedis(s.expected)}</span>
                    </span>
                    <span className="col-start-1 row-start-2 flex flex-wrap items-center gap-2 sm:justify-end sm:col-start-auto sm:row-start-auto">
                      {s.status === "open" ? <span className="text-[13px] text-muted-foreground">Not counted yet</span> : <DifferenceTag difference={s.difference} />}
                      <StatusPill status={s.status} />
                    </span>
                    <ChevronRight className="col-start-2 row-span-2 row-start-1 size-5 text-muted-foreground sm:col-start-auto sm:row-span-1 sm:row-start-auto" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ShiftDialog shift={selected} onClose={() => setSelectedId(null)} />
    </PageTransition>
  );
}

function ShiftDialog({ shift, onClose }: { shift: CashShift | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(shift)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[560px]">
        {shift && <ShiftDetail shift={shift} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

export function ShiftDetail({ shift, onDone }: { shift: CashShift; onDone: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const me = getStaff().id;
  const [note, setNote] = useState("");
  const payments = useQuery({ queryKey: ["cash", "payments", shift.id], queryFn: () => getShiftPayments(shift.id), retry: 1 });
  const total = useMemo(() => (payments.data ?? []).reduce((sum, p) => sum + p.amount, 0), [payments.data]);
  const mutation = useMutation({
    retry: 0,
    mutationFn: () => reviewCashShift(shift.id, note.trim()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      onDone();
    },
  });
  const different = shift.difference !== null && Math.abs(shift.difference) >= 0.005;
  const noteOk = !different || note.trim().length >= 5;
  const mine = shift.openedBy === me;

  return (
    <>
      <DialogHeader className="px-6 pt-6">
        <DialogTitle className="font-display text-[22px] font-bold">{shift.openedByName}</DialogTitle>
        <DialogDescription>
          {format(new Date(shift.openedAt), "EEEE d MMMM, HH:mm")}
          {shift.closedAt ? ` to ${format(new Date(shift.closedAt), "HH:mm")}` : " (still open)"}
        </DialogDescription>
      </DialogHeader>

      <div className="mx-6 mt-4 flex flex-wrap items-center gap-2">
        {shift.status === "open" ? <span className="text-[14px] text-muted-foreground">The drawer has not been counted yet.</span> : <DifferenceTag difference={shift.difference} size="lg" />}
        <StatusPill status={shift.status} />
      </div>

      <dl className="mx-6 mt-3 grid grid-cols-[1fr_auto] text-[15px]">
        {(
          [
            ["Float at the start", cedis(shift.openingFloat)],
            ["Cash payments in this shift", payments.isPending ? "…" : cedis(total)],
            ["The drawer should hold", shift.expected === null ? "-" : cedis(shift.expected)],
            ["Counted", shift.counted === null ? "-" : cedis(shift.counted)],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="border-t border-border py-2.5 text-muted-foreground first:border-t-0">{label}</dt>
            <dd className="num border-t border-border py-2.5 text-right font-bold first:border-t-0">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mx-6 mt-4">
        <h3 className="mb-2 text-[14px] font-bold">Cash payments in this shift</h3>
        {payments.isError ? (
          <p className="text-[14px] text-muted-foreground">The payments could not be loaded.</p>
        ) : payments.isPending ? (
          <Skeleton className="h-16 rounded-xl" />
        ) : payments.data.length === 0 ? (
          <p className="text-[14px] text-muted-foreground">No cash payments were taken in this shift.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl ring-1 ring-border">
            {payments.data.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[14.5px]">
                <span className="num text-muted-foreground">{format(new Date(p.createdAt), "HH:mm")}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.reference ?? ""}</span>
                <span className="text-[13px] text-muted-foreground">{p.status === "confirmed" ? "Confirmed" : "Not confirmed yet"}</span>
                <span className="num font-bold">{cedis(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="px-6 pt-4 pb-6">
        {shift.status === "reviewed" ? (
          <div className="rounded-xl bg-[#e3f4ec] px-4 py-3 text-[15px]">
            <p className="flex items-center gap-2 font-bold text-[var(--verd)]">
              <CheckCircle2 className="size-5" aria-hidden /> Reviewed by {shift.reviewedByName ?? "a manager"}
              {shift.reviewedAt ? `, ${format(new Date(shift.reviewedAt), "d MMM HH:mm")}` : ""}
            </p>
            {shift.reviewNote && <p className="mt-1 text-foreground">{shift.reviewNote}</p>}
          </div>
        ) : shift.status === "open" ? null : mine ? (
          <p className="rounded-xl bg-[#fbf0dc] px-4 py-3 text-[15px] font-semibold text-[var(--ochre-ink)]">
            You ran this shift, so someone else has to review it.
          </p>
        ) : (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (noteOk && !mutation.isPending && online) mutation.mutate();
            }}
          >
            <label htmlFor="review-note" className="text-[14px] font-bold">
              Your note {different ? "" : <span className="font-normal text-muted-foreground">(optional)</span>}
            </label>
            <Textarea
              id="review-note"
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="text-base"
              placeholder={different ? "What did you find? For example: counted again with Ama, change given to a guest." : "Anything to remember about this shift"}
            />
            {different && note.trim().length < 5 && <p className="text-[13px] text-muted-foreground">The count was not exact, so a short note is needed.</p>}
            {mutation.isError && (
              <p role="alert" className="rounded-lg bg-[#fbe6e6] px-3 py-2 text-[14px] font-semibold text-[var(--danger)]">
                {cashShiftError(mutation.error)}
              </p>
            )}
            <Button type="submit" size="lg" disabled={!noteOk || mutation.isPending || !online}>
              <TextSwap>{!online ? "No internet" : mutation.isPending ? "Saving…" : "I have checked this shift"}</TextSwap>
            </Button>
          </form>
        )}
      </div>
    </>
  );
}
