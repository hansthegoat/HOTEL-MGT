import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  BedDouble,
  CalendarX2,
  CheckCircle2,
  ChevronRight,
  History,
  Loader2,
  Moon,
  Play,
  Settings2,
  TriangleAlert,
  UserX,
  Wallet,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { PageTransition } from "@/components/motion/PageTransition";
import { StatCard, Panel } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getStaff } from "@/lib/auth";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import {
  currentBusinessDate,
  getAuditHistory,
  getAuditPreview,
  nightAuditError,
  nightAuditNotSwitchedOn,
  runNightAudit,
  type AuditDay,
  type AuditException,
  type AuditPreview,
} from "@/lib/api/night-audit";
import { cn } from "@/lib/utils";

const HISTORY_KEY = ["night-audit", "history"] as const;
const PREVIEW_KEY = ["night-audit", "preview"] as const;
const money = new Intl.NumberFormat("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cedis = (n: number) => `GH₵ ${money.format(n)}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const clock = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "";
const longDate = (d: string) => (d ? format(parseISO(d), "EEEE d MMMM yyyy") : "");
const shortDate = (d: string) => (d ? format(parseISO(d), "EEE d MMM") : "");

const noRetryIfOff = (n: number, err: unknown) => !nightAuditNotSwitchedOn(err) && n < 1;

/** The screen with real data. */
export function NightAuditPage() {
  const staff = getStaff();
  const online = useOnline();
  const qc = useQueryClient();
  const canRun = staff.roles.includes("Owner") || staff.roles.includes("Manager");
  const date = currentBusinessDate();
  const [justRan, setJustRan] = useState(false);

  const history = useQuery({ queryKey: HISTORY_KEY, queryFn: () => getAuditHistory(), retry: noRetryIfOff });
  const preview = useQuery({ queryKey: [...PREVIEW_KEY, date], queryFn: () => getAuditPreview(date), enabled: canRun, retry: 1 });

  const run = useMutation({
    mutationFn: () => runNightAudit(date),
    retry: 0,
    onSuccess: (r) => {
      setJustRan(true);
      void qc.invalidateQueries({ queryKey: ["night-audit"] });
      void qc.invalidateQueries({ queryKey: ["reservations"] });
      toast.success(r.alreadyClosed ? "This day was already closed. Nothing was posted again." : "Night audit done. The day is closed.");
    },
    onError: (err) => toast.error(nightAuditError(err)),
  });

  return (
    <NightAuditView
      date={date}
      days={history.data}
      loading={history.isPending}
      error={history.isError ? nightAuditError(history.error) : null}
      notSwitchedOn={nightAuditNotSwitchedOn(history.error) || (run.isError && nightAuditNotSwitchedOn(run.error))}
      onRetry={() => history.refetch()}
      canRun={canRun}
      online={online}
      preview={preview.data}
      running={run.isPending}
      justRan={justRan}
      onRun={() => run.mutate()}
    />
  );
}

export interface NightAuditViewProps {
  date: string;
  days: AuditDay[] | undefined;
  loading: boolean;
  error: string | null;
  notSwitchedOn: boolean;
  onRetry: () => void;
  canRun: boolean;
  online: boolean;
  preview: AuditPreview | undefined;
  running: boolean;
  justRan?: boolean;
  onRun: () => void;
}

/** Fed with data so it can be previewed and tested without a session. */
export function NightAuditView(p: NightAuditViewProps) {
  const [confirming, setConfirming] = useState(false);
  const today = p.days?.find((d) => d.businessDate === p.date);
  const closed = today?.status === "closed" ? today : undefined;
  const past = (p.days ?? []).filter((d) => d.businessDate !== p.date);
  const scheduled = (p.days ?? []).some((d) => d.runByScheduler);

  return (
    <PageTransition>
      <div className="mx-auto max-w-4xl pb-10">
        <div className="mb-6 md:mb-8">
          <h1 className="font-display text-[28px] leading-tight font-bold tracking-[-0.02em] md:text-[32px]">Night audit</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">Closes the day: posts each guest's room charge and shows what needs a look.</p>
        </div>

        {p.notSwitchedOn ? (
          <NotSwitchedOn />
        ) : p.error ? (
          <ErrorAlert message={p.error} onRetry={p.onRetry} />
        ) : (
          <div className="grid gap-5">
            <DayCard
              date={p.date}
              closed={closed}
              loading={p.loading}
              canRun={p.canRun}
              online={p.online}
              running={p.running}
              scheduled={scheduled}
              onAsk={() => setConfirming(true)}
            />

            {closed && <ResultBlock day={closed} fresh={p.justRan === true} />}

            <Panel title="Earlier days" icon={History}>
              {p.loading ? (
                <div className="grid gap-3" aria-hidden>
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
              ) : past.length === 0 ? (
                <EmptyState icon={Moon} title="No earlier night audits yet." />
              ) : (
                <ul className="grid gap-2.5">
                  {past.map((d) => (
                    <HistoryRow key={d.id} day={d} />
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}

        <ConfirmDialog
          open={confirming}
          onClose={() => setConfirming(false)}
          preview={p.preview}
          running={p.running}
          online={p.online}
          onConfirm={() => {
            p.onRun();
            setConfirming(false);
          }}
        />
      </div>
    </PageTransition>
  );
}

function NotSwitchedOn() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl bg-card px-6 py-12 text-center shadow-sm ring-1 ring-border">
      <span className="grid size-16 place-items-center rounded-2xl bg-[#fbf0dc] text-[var(--ochre-ink)]">
        <Moon className="size-8" strokeWidth={1.8} aria-hidden />
      </span>
      <h2 className="font-display text-[22px] font-bold">The new night audit is not switched on yet</h2>
      <p className="text-[15px] text-muted-foreground">
        Nothing is wrong with your account. The owner needs to turn this feature on first. Until then, no room charges are posted by the audit, so tell the manager.
      </p>
    </div>
  );
}

function DayCard({
  date,
  closed,
  loading,
  canRun,
  online,
  running,
  scheduled,
  onAsk,
}: {
  date: string;
  closed: AuditDay | undefined;
  loading: boolean;
  canRun: boolean;
  online: boolean;
  running: boolean;
  scheduled: boolean;
  onAsk: () => void;
}) {
  const how = scheduled ? "Runs by itself at 03:00, or when a manager presses Run." : "Runs when a manager presses Run.";
  return (
    <section className="surface-brand rounded-2xl p-6 shadow-sm sm:p-8" aria-busy={running}>
      <p className="flex items-center gap-2 text-[15px] font-semibold text-muted-foreground">
        <Moon className="size-5" aria-hidden /> Business day
      </p>
      <h2 className="font-display mt-1 text-[26px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[34px]">{longDate(date)}</h2>

      {loading ? (
        <Skeleton className="mt-5 h-8 w-64 bg-white/10" />
      ) : closed ? (
        <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[18px] font-bold">
          <CheckCircle2 className="size-6 shrink-0 text-[#7fd4aa]" aria-hidden />
          <span>
            Closed {closed.closedByName ? `by ${closed.closedByName} ` : ""}at {clock(closed.closedAt)}
          </span>
        </p>
      ) : (
        <p className="mt-4 flex items-center gap-2.5 text-[18px] font-bold">
          <Clock className="size-6 shrink-0 text-[#e7c27e]" aria-hidden />
          <span>Not run yet</span>
        </p>
      )}

      <p className="mt-2 text-[14.5px] text-muted-foreground">{how}</p>

      {!closed && !loading && (
        <div className="mt-6">
          {canRun ? (
            <>
              <button
                type="button"
                onClick={onAsk}
                disabled={running || !online}
                className="inline-flex min-h-16 w-full cursor-pointer items-center justify-center gap-3 rounded-xl bg-[#e7c27e] px-8 text-[19px] font-extrabold text-[#131a2c] shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_2px_4px_rgb(0_0_0/0.2),0_8px_20px_-8px_rgb(0_0_0/0.5)] transition-[transform,background-color,opacity] duration-150 ease-out outline-offset-4 hover:bg-[#efd093] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto"
              >
                {running ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Play className="size-6" aria-hidden />}
                {running ? "Posting room charges. Please wait." : online ? "Run night audit" : OFFLINE_REASON}
              </button>
              {running && <p className="mt-3 text-[14px] text-muted-foreground">Do not close this page until it says done.</p>}
            </>
          ) : (
            <p className="text-[15px] text-muted-foreground">Only an owner or manager can run the night audit.</p>
          )}
        </div>
      )}
    </section>
  );
}

const KIND: Record<string, { icon: typeof TriangleAlert; label: string }> = {
  no_rate: { icon: Wallet, label: "No rate" },
  no_folio: { icon: Wallet, label: "No bill" },
  overstay: { icon: BedDouble, label: "Still in the room" },
  no_show_candidate: { icon: UserX, label: "Did not arrive" },
  owes: { icon: Wallet, label: "Owes money" },
};

function ExceptionRow({ e }: { e: AuditException }) {
  const k = KIND[e.kind] ?? { icon: TriangleAlert, label: "Needs a look" };
  const Icon = k.icon;
  const body = (
    <>
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#fbf0dc] text-[var(--ochre-ink)]">
        <Icon className="size-5" strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-[var(--ochre-ink)]">{k.label}</span>
        <span className="block text-[15.5px] leading-snug font-semibold">{e.message}</span>
      </span>
      <span className="hidden shrink-0 items-center gap-1 text-[14px] font-bold text-muted-foreground sm:flex">
        {e.kind === "no_rate" ? "Set the rate" : "Open"}
        <ChevronRight className="size-4" aria-hidden />
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground sm:hidden" aria-hidden />
    </>
  );
  const cls =
    "flex min-h-16 items-center gap-3.5 rounded-xl border border-border bg-card px-3.5 py-2.5 transition-[background-color,transform] duration-150 ease-out hover:bg-hover active:scale-[0.99]";
  if (e.kind === "no_rate")
    return (
      <Link to="/units" className={cls}>
        {body}
      </Link>
    );
  if (e.reservationId)
    return (
      <Link to="/reservations/$id" params={{ id: e.reservationId }} className={cls}>
        {body}
      </Link>
    );
  return <div className={cls}>{body}</div>;
}

function ResultBlock({ day, fresh }: { day: AuditDay; fresh: boolean }) {
  const n = day.exceptions.length;
  return (
    <div className={cn("grid gap-5", fresh && "page-enter")}>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={BedDouble} tone="blue" value={day.roomsCharged} label={day.roomsCharged === 1 ? "Room charged" : "Rooms charged"} />
        <StatCard icon={Wallet} tone="green" value={cedis(day.amountCharged)} label="Posted to guest bills" />
        <StatCard
          icon={n ? TriangleAlert : CheckCircle2}
          tone={n ? "gold" : "green"}
          value={n}
          label={n === 1 ? "Thing to look at" : "Things to look at"}
          note={n ? "The owner sees these too" : "All clear"}
          noteTone={n ? "bad" : "good"}
        />
      </div>
      {n > 0 && (
        <Panel title="Needs a look" icon={TriangleAlert}>
          <ul className="grid gap-2.5">
            {day.exceptions.map((e, i) => (
              <li key={`${e.kind}-${e.reservationId ?? i}-${i}`}>
                <ExceptionRow e={e} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function HistoryRow({ day }: { day: AuditDay }) {
  const [open, setOpen] = useState(false);
  const n = day.exceptions.length;
  const closed = day.status === "closed";
  return (
    <li className="rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={() => n > 0 && setOpen((o) => !o)}
        aria-expanded={n > 0 ? open : undefined}
        className={cn("flex min-h-16 w-full items-center gap-3.5 px-3.5 py-2.5 text-left", n > 0 && "cursor-pointer hover:bg-hover")}
      >
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", closed ? "bg-[#e3f4ec] text-[var(--verd)]" : "bg-hover text-muted-foreground")}>
          {closed ? <CheckCircle2 className="size-5" aria-hidden /> : <CalendarX2 className="size-5" aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15.5px] font-bold">{shortDate(day.businessDate)}</span>
          <span className="block text-[13.5px] text-muted-foreground">
            {closed
              ? `${plural(day.roomsCharged, "room", "rooms")} · ${cedis(day.amountCharged)} · closed ${day.runByScheduler ? "automatically" : day.closedByName ? `by ${day.closedByName}` : ""} at ${clock(day.closedAt)}`
              : "Not run"}
          </span>
        </span>
        {n > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#fbf0dc] px-2.5 py-1 text-[12.5px] font-bold text-[var(--ochre-ink)]">
            <TriangleAlert className="size-3.5" aria-hidden /> {plural(n, "thing", "things")}
          </span>
        )}
      </button>
      {open && n > 0 && (
        <ul className="grid gap-2 border-t border-border p-3">
          {day.exceptions.map((e, i) => (
            <li key={i}>
              <ExceptionRow e={e} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Read-back before any charge is posted. */
function ConfirmDialog({
  open,
  onClose,
  preview,
  running,
  online,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  preview: AuditPreview | undefined;
  running: boolean;
  online: boolean;
  onConfirm: () => void;
}) {
  const guests = preview?.guests;
  const missing = preview?.missingRates ?? [];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">Run the night audit?</DialogTitle>
          <DialogDescription className="text-[16px] text-foreground">
            {guests === undefined
              ? "This posts tonight's room charges and closes the day."
              : `This posts tonight's room charges for ${plural(guests, "guest", "guests")}. Run it?`}
          </DialogDescription>
        </DialogHeader>
        <div className="px-6 pt-4 text-[14.5px] text-muted-foreground">
          <p>Each charge is one night at the room's rate. Once the day is closed it cannot be run again.</p>
          {missing.length > 0 && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#fbf0dc] px-3.5 py-3 font-semibold text-[var(--ochre-ink)]">
              <Settings2 className="mt-0.5 size-5 shrink-0" aria-hidden />
              {missing.length === 1 ? `${missing[0]} has` : `${missing.join(", ")} have`} no rate, so no charge is posted for {missing.length === 1 ? "it" : "them"}. You can fix the rate afterwards.
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-3 px-6 py-6 sm:flex-row sm:justify-end">
          <Button variant="outline" className="min-h-14 text-[16px] sm:min-w-28" onClick={onClose} disabled={running}>
            Not yet
          </Button>
          <Button className="min-h-14 text-[16px] sm:min-w-44" onClick={onConfirm} disabled={running || !online}>
            <Play aria-hidden /> Yes, run it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
