import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { CheckCircle2, Clock, Coins, DoorOpen, Lock, Receipt, Wallet } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { Panel, StatCard } from "@/components/dashboard/Dashboard";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { getStaff } from "@/lib/auth";
import { pesewasToCedis } from "@/lib/cash-count";
import {
  cashShiftError,
  cashShiftsNotSwitchedOn,
  closeCashShift,
  getMyCashShift,
  getMyLastShift,
  openCashShift,
  type CashShift,
  type CloseResult,
  type MyCashShift,
} from "@/lib/api/cash-shifts";
import { useOnline } from "@/hooks/use-online";
import { CashCounter, CountTotal, DifferenceTag, NotSwitchedOn, ReadBackDialog, cedis, useCounter } from "./cash-ui";

const KEY = ["cash", "mine"] as const;
const noRetryIfOff = (n: number, err: unknown) => !cashShiftsNotSwitchedOn(err) && n < 1;

/** Reception: open the drawer by counting the float, take cash, close by counting blind. */
export function CashDrawerPage() {
  const qc = useQueryClient();
  const online = useOnline();
  const staffId = getStaff().id;
  const open = useQuery({ queryKey: [...KEY, "open"], queryFn: getMyCashShift, retry: noRetryIfOff });
  const last = useQuery({
    queryKey: [...KEY, "last", staffId],
    queryFn: () => getMyLastShift(staffId),
    retry: noRetryIfOff,
  });
  const [result, setResult] = useState<CloseResult | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: KEY });

  if (open.isError && cashShiftsNotSwitchedOn(open.error))
    return (
      <PageTransition>
        <Heading />
        <NotSwitchedOn />
      </PageTransition>
    );

  return (
    <PageTransition>
      <Heading />
      {open.isPending ? (
        <div className="grid gap-4" aria-hidden>
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : open.isError ? (
        <ErrorAlert message={cashShiftError(open.error)} onRetry={() => open.refetch()} />
      ) : open.data ? (
        <OpenShift shift={open.data} online={online} onClosed={(r) => { setResult(r); void refresh(); }} />
      ) : (
        <div className="grid gap-6">
          {result ? <Result result={result} onDone={() => setResult(null)} /> : null}
          <StartShift online={online} onOpened={() => { setResult(null); void refresh(); }} />
          {!result && last.data ? <LastShift shift={last.data} /> : null}
        </div>
      )}
    </PageTransition>
  );
}

function Heading() {
  return (
    <div className="mb-6 md:mb-8">
      <h1 className="font-display text-[28px] leading-tight font-bold tracking-[-0.02em] md:text-[32px]">My cash drawer</h1>
      <p className="mt-1 text-[15px] text-muted-foreground">Count the cash when you start and when you finish. Every cedi is recorded.</p>
    </div>
  );
}

function StartShift({ online, onOpened }: { online: boolean; onOpened: () => void }) {
  const c = useCounter();
  const [confirm, setConfirm] = useState(false);
  const mutation = useMutation({
    retry: 0,
    mutationFn: () => openCashShift(pesewasToCedis(c.total)),
    onSuccess: () => {
      setConfirm(false);
      c.reset();
      onOpened();
    },
  });
  return (
    <Panel title="Start your shift" icon={DoorOpen}>
      <p className="mb-5 text-[15px] text-muted-foreground">
        Count the money already in the drawer (the float). Type how many notes and coins you have.
      </p>
      <CashCounter counts={c.counts} other={c.other} onCounts={c.setCounts} onOther={c.setOther} idPrefix="float" />
      <CountTotal pesewas={c.total} label="Float in the drawer">
        <Button size="lg" className="w-full sm:w-auto" disabled={c.total <= 0} onClick={() => { mutation.reset(); setConfirm(true); }}>
          Open my shift
        </Button>
      </CountTotal>
      {c.total <= 0 && <p className="mt-2 text-[13px] text-muted-foreground">If the drawer is empty, ask the manager for a float first.</p>}
      <ReadBackDialog
        open={confirm}
        title="Open the shift?"
        sentence="Check the amount. It is saved as the money you started with."
        amount={pesewasToCedis(c.total)}
        confirmLabel="Yes, open my shift"
        pendingLabel="Opening…"
        pending={mutation.isPending}
        offline={!online}
        error={mutation.isError ? cashShiftError(mutation.error) : null}
        onCancel={() => setConfirm(false)}
        onConfirm={() => mutation.mutate()}
      />
    </Panel>
  );
}

function OpenShift({ shift, online, onClosed }: { shift: MyCashShift; online: boolean; onClosed: (r: CloseResult) => void }) {
  const c = useCounter();
  const [confirm, setConfirm] = useState(false);
  const mutation = useMutation({
    retry: 0,
    mutationFn: () => closeCashShift(pesewasToCedis(c.total)),
    onSuccess: (r) => {
      setConfirm(false);
      c.reset();
      onClosed(r);
    },
  });
  const since = format(new Date(shift.openedAt), "HH:mm");
  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard icon={Clock} tone="green" value={`Open since ${since}`} label="Your shift is running" note={format(new Date(shift.openedAt), "EEEE d MMMM")} />
        <StatCard
          icon={Receipt}
          tone="blue"
          value={shift.cashPaymentsCount}
          label={shift.cashPaymentsCount === 1 ? "cash payment taken" : "cash payments taken"}
          note="Counted by the system"
        />
      </div>
      <Panel title="Finish your shift" icon={Lock}>
        <p className="mb-1 text-[15px] font-semibold">Count all the cash in the drawer, notes and coins.</p>
        <p className="mb-5 text-[15px] text-muted-foreground">
          Do not look anything up. You will not see what the drawer should hold until after you close. This keeps the count honest.
        </p>
        <CashCounter counts={c.counts} other={c.other} onCounts={c.setCounts} onOther={c.setOther} idPrefix="close" />
        <CountTotal pesewas={c.total} label="Cash you counted">
          <Button size="lg" className="w-full sm:w-auto" onClick={() => { mutation.reset(); setConfirm(true); }}>
            Finish counting
          </Button>
        </CountTotal>
        <ReadBackDialog
          open={confirm}
          title="Close the shift?"
          sentence={`You counted ${cedis(pesewasToCedis(c.total))}. Close the shift? You cannot change the count after this.`}
          amount={pesewasToCedis(c.total)}
          confirmLabel="Yes, close the shift"
          pendingLabel="Closing…"
          pending={mutation.isPending}
          offline={!online}
          error={mutation.isError ? cashShiftError(mutation.error) : null}
          onCancel={() => setConfirm(false)}
          onConfirm={() => mutation.mutate()}
        />
      </Panel>
    </div>
  );
}

function plainVerdict(difference: number) {
  if (Math.abs(difference) < 0.005) return "Your count matches. Well done.";
  return difference < 0
    ? `The drawer is ${cedis(Math.abs(difference))} short. The manager will look at it with you.`
    : `The drawer has ${cedis(difference)} too much. The manager will look at it with you.`;
}

function Result({ result, onDone }: { result: CloseResult; onDone: () => void }) {
  return (
    <section aria-live="polite" className="rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border sm:p-6">
      <div className="flex items-center gap-2.5">
        <CheckCircle2 className="size-6 text-[var(--verd)]" aria-hidden />
        <h2 className="font-display text-[21px] font-bold">Shift closed</h2>
        <span className="ml-auto"><DifferenceTag difference={result.difference} size="lg" /></span>
      </div>
      <p className="mt-2 text-[16px] font-semibold">{plainVerdict(result.difference)}</p>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-0 text-[16px]">
        <Row label="Float at the start" value={cedis(result.openingFloat)} />
        <Row label="You counted" value={cedis(result.counted)} />
        <Row label="The drawer should hold" value={cedis(result.expected)} />
      </dl>
      <Button variant="outline" size="lg" className="mt-5" onClick={onDone}>
        Done
      </Button>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="border-t border-border py-3 text-muted-foreground first:border-t-0">{label}</dt>
      <dd className="num border-t border-border py-3 text-right font-bold first:border-t-0">{value}</dd>
    </>
  );
}

function LastShift({ shift }: { shift: CashShift }) {
  return (
    <Panel title="Your last shift" icon={Wallet}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
        <span className="text-muted-foreground">
          {format(new Date(shift.openedAt), "EEE d MMM, HH:mm")} to {shift.closedAt ? format(new Date(shift.closedAt), "HH:mm") : "…"}
        </span>
        <span className="num font-bold">Counted {shift.counted === null ? "-" : cedis(shift.counted)}</span>
        <DifferenceTag difference={shift.difference} />
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Coins className="size-4" aria-hidden /> {shift.status === "reviewed" ? "Checked by " + (shift.reviewedByName ?? "the manager") : "Waiting for the manager to check"}
        </span>
      </div>
    </Panel>
  );
}
