import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { ArrowLeft, Ban, CalendarPlus, CircleCheck, Mail, Phone, Receipt, TriangleAlert, UserX, History, Wallet, Pencil, Clock, Undo2 } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { Panel } from "@/components/dashboard/Dashboard";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { cn, formatCedis } from "@/lib/utils";
import type { BookingEvent, BookingMoney } from "@/lib/api/reservations";
import { DepositPanel } from "./DepositPanel";
import { depositLine, type DepositInfo } from "./deposit";
import { BookingTag, arrivalPassed, canCancel, canNoShow, kindOf, nightsBetween, nightsWord } from "./status";

export interface BookingDetail {
  id: string;
  guest: string;
  guestPhone: string;
  guestEmail: string;
  unitName: string;
  unitType: string;
  checkIn: string;
  checkOut: string;
  status: string;
  balance: number;
  /** Deposit columns; missing before the database script is applied. */
  depositStatus?: DepositInfo["status"] | undefined;
  depositDue?: number | null | undefined;
  depositDueBy?: string | null | undefined;
}

interface Source<T> {
  data: T | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
}

const longDay = (iso: string) => format(parseISO(iso), "EEE d MMM yyyy");

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[14px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[17px] font-bold">{children}</dd>
    </div>
  );
}

function Figure({
  label,
  value,
  tone,
  big,
  loading,
}: {
  label: string;
  value: number | undefined;
  tone?: "good" | "bad" | undefined;
  big?: boolean;
  loading?: boolean;
}) {
  return (
    <div className={cn("rounded-xl px-5 py-4", big ? (tone === "bad" ? "bg-[#fbe6e6]" : "bg-[#e3f4ec]") : "bg-hover")}>
      <p className={cn("text-[15px] font-semibold", big ? "" : "text-muted-foreground")}>{label}</p>
      {loading || value === undefined ? (
        <Skeleton className="mt-2 h-9 w-32" />
      ) : (
        <p
          className={cn(
            "font-display num mt-1 text-[32px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[36px]",
            big && (tone === "bad" ? "text-[var(--danger)]" : "text-[var(--verd)]"),
          )}
        >
          <TextSwap>{formatCedis(value)}</TextSwap>
        </p>
      )}
    </div>
  );
}

const EVENT_LOOK = {
  created: { word: "Booked", icon: CalendarPlus },
  deposit_paid: { word: "Deposit paid", icon: CircleCheck },
  hold_released: { word: "Hold released, no deposit", icon: Clock },
  deposit_refund_due: { word: "Deposit to refund", icon: Undo2 },
  changed: { word: "Dates or room changed", icon: Pencil },
  cancelled: { word: "Cancelled", icon: Ban },
  no_show: { word: "Marked as no-show", icon: UserX },
} as const;

function Timeline({ events }: { events: Source<BookingEvent[]> }) {
  if (events.error) return <ErrorAlert message="Couldn't load what happened to this booking." onRetry={events.retry} />;
  if (events.loading || !events.data)
    return (
      <div className="grid gap-4" aria-hidden>
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  if (events.data.length === 0) return <p className="text-[15px] text-muted-foreground">Nothing has been recorded for this booking yet.</p>;
  return (
    <ol className="content-reveal">
      {events.data.map((e, i) => {
        const look = EVENT_LOOK[e.event] ?? EVENT_LOOK.changed;
        const Icon = look.icon;
        return (
          <li key={e.id} className="relative flex gap-4 pb-5 last:pb-0">
            {i < events.data!.length - 1 && <span aria-hidden className="absolute top-10 bottom-0 left-[19px] w-px bg-border" />}
            <span
              className={cn(
                "relative grid size-10 shrink-0 place-items-center rounded-full",
                i === 0 ? "bg-[#fbf0dc] text-[var(--ochre-ink)]" : "bg-hover text-muted-foreground",
              )}
            >
              <Icon className="size-5" strokeWidth={1.9} aria-hidden />
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-[16px] font-bold">{look.word}</p>
              <p className="text-[14px] text-muted-foreground">
                {e.by ? `${e.by} · ` : ""}
                <span className="num" title={format(parseISO(e.at), "d MMM yyyy, HH:mm")}>
                  {format(parseISO(e.at), "d MMM, HH:mm")} ({formatDistanceToNow(parseISO(e.at), { addSuffix: true })})
                </span>
              </p>
              {e.reason && <p className="mt-1 text-[15px]">&ldquo;{e.reason}&rdquo;</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One booking: who, which room and dates, what is owed, what happened, and what can be done next.
 * Fed with data (and the action buttons as a slot) so it can be previewed without a session.
 */
export function BookingDetailView({
  booking,
  money,
  events,
  canEdit,
  isFrontOffice,
  editAction,
  checkInAction,
  paymentAction,
  moneyExtra,
  extraAction,
  bill,
  guestIdLine,
  onCancel,
  onNoShow,
  today = new Date(),
}: {
  booking: BookingDetail;
  money: Source<BookingMoney>;
  events: Source<BookingEvent[]>;
  /** Edit is allowed for this booking and this person. */
  canEdit: boolean;
  isFrontOffice: boolean;
  editAction: ReactNode;
  checkInAction?: ReactNode;
  /** Green "Take payment" (button + dialog), given only when money is owed and the booking is open. */
  paymentAction?: ReactNode;
  /** Under the money figures: receipts and guest emails. */
  moneyExtra?: ReactNode;
  /** Outline "Add extra" (button + dialog), given only to people who may add one now. */
  extraAction?: ReactNode;
  /** The bill line by line (room nights, extras, voids). */
  bill?: ReactNode;
  /** The lead guest's ID, masked, for roles allowed to see it. */
  guestIdLine?: ReactNode;
  onCancel: () => void;
  onNoShow: () => void;
  today?: Date;
}) {
  const b = booking;
  const nights = nightsBetween(b.checkIn, b.checkOut);
  const k = kindOf(b.status);
  const showCancel = isFrontOffice && canCancel(b.status);
  const showNoShow = isFrontOffice && canNoShow(b, today);
  const passed = arrivalPassed(b, today);
  const owed = money.data?.balance ?? b.balance;
  const hasActions = canEdit || showCancel || showNoShow || Boolean(checkInAction) || Boolean(paymentAction) || Boolean(extraAction);
  const deposit: DepositInfo = { status: b.depositStatus ?? "not_needed", due: b.depositDue ?? null, dueBy: b.depositDueBy ?? null };
  const ended = k === "cancelled" || k === "no_show" || k === "left";

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <Link
          to="/reservations"
          className="-ml-2 inline-flex min-h-11 w-fit items-center gap-2 rounded-lg px-2 text-[15px] font-semibold text-[var(--guest)] hover:bg-hover"
        >
          <ArrowLeft className="size-5" aria-hidden /> All bookings
        </Link>

        <section className="rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <h1 className="font-display text-[32px] leading-tight font-bold break-words sm:text-[40px]">{b.guest}</h1>
              <p className="num mt-1 text-[14px] text-muted-foreground">Booking {b.id.substring(0, 8).toUpperCase()}</p>
            </div>
            <BookingTag status={b.status} size="lg" />
          </div>

          {passed && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[15px] font-semibold text-[var(--danger)]">
              <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
              The arrival date has passed and the guest has not checked in.
            </p>
          )}

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-6 lg:grid-cols-4">
            <Fact label="Room">
              {b.unitName}
              {b.unitType && <span className="block text-[14px] font-normal text-muted-foreground capitalize">{b.unitType}</span>}
            </Fact>
            <Fact label="Arrives">
              <span className="num">{longDay(b.checkIn)}</span>
            </Fact>
            <Fact label="Leaves">
              <span className="num">{longDay(b.checkOut)}</span>
            </Fact>
            <Fact label="Stay">
              <span className="num">{nightsWord(nights)}</span>
            </Fact>
          </dl>

          {guestIdLine && (
            <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border pt-5 text-[15px]">
              <span className="text-muted-foreground">Guest ID</span>
              <span className="font-bold">{guestIdLine}</span>
            </div>
          )}

          {(b.guestPhone || b.guestEmail) && (
            <div className="mt-5 grid gap-3 border-t border-border pt-5 sm:flex sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
              {b.guestPhone && (
                <Button asChild variant="outline" size="lg">
                  <a href={`tel:${b.guestPhone}`}>
                    <Phone aria-hidden /> Call {b.guestPhone}
                  </a>
                </Button>
              )}
              {b.guestEmail && (
                <Button asChild variant="outline" size="lg">
                  <a href={`mailto:${b.guestEmail}`} className="max-w-full">
                    <Mail aria-hidden /> <span className="truncate">{b.guestEmail}</span>
                  </a>
                </Button>
              )}
            </div>
          )}
        </section>

        <Panel title="Money" icon={Wallet}>
          {money.error ? (
            <div className="grid gap-4">
              <ErrorAlert message="Couldn't load the bill details. The balance below is the last one saved." onRetry={money.retry} />
              <Figure big label="Still to pay" value={b.balance} tone={b.balance > 0 ? "bad" : "good"} />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Figure label="Charged so far" value={money.data?.charged} loading={money.loading} />
              <Figure label="Paid" value={money.data?.paid} loading={money.loading} />
              <Figure
                big
                label={owed > 0 ? "Still to pay" : "Nothing to pay"}
                value={money.loading ? undefined : owed}
                tone={owed > 0 ? "bad" : "good"}
                loading={money.loading}
              />
            </div>
          )}
          <p className="mt-3 text-[14px] text-muted-foreground">
            {ended
              ? "This booking is closed."
              : "The room is charged one night at a time, so \"Charged so far\" grows during the stay. Extras are included."}
          </p>
          {bill && <div className="mt-5 border-t border-border pt-5">{bill}</div>}
          {moneyExtra}
        </Panel>

        {depositLine(deposit) && <DepositPanel reservationId={b.id} guest={b.guest} deposit={deposit} canSend={isFrontOffice} now={today} />}

        {hasActions && (
          <Panel title="What do you want to do?" icon={Receipt}>
            <div className="grid gap-3 sm:flex sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
              {paymentAction}
              {checkInAction}
              {extraAction}
              {canEdit && editAction}
              {showNoShow && (
                <Button size="lg" variant="outline" onClick={onNoShow} className="text-[var(--danger)] hover:text-[var(--danger)]">
                  <UserX aria-hidden /> Mark no-show
                </Button>
              )}
              {showCancel && (
                <Button size="lg" variant="outline" onClick={onCancel} className="text-[var(--danger)] hover:text-[var(--danger)]">
                  <Ban aria-hidden /> Cancel booking
                </Button>
              )}
            </div>
            {!isFrontOffice && (
              <p className="mt-3 text-[14px] text-muted-foreground">Changes to a booking are made by front-office staff.</p>
            )}
          </Panel>
        )}
        {!hasActions && ended && (
          <p className="flex items-center gap-2 text-[15px] text-muted-foreground">
            <CircleCheck className="size-5" aria-hidden /> Nothing more to do on this booking.
          </p>
        )}

        <Panel title="What happened" icon={History}>
          <Timeline events={events} />
        </Panel>
      </div>
    </PageTransition>
  );
}

export function BookingDetailSkeleton() {
  return (
    <div className="grid gap-5" aria-hidden>
      <Skeleton className="h-11 w-36" />
      <div className="grid gap-4 rounded-2xl bg-card p-7 shadow-sm ring-1 ring-border">
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-4 w-40" />
        <div className="mt-4 grid grid-cols-2 gap-5 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
      <div className="grid gap-3 rounded-2xl bg-card p-6 shadow-sm ring-1 ring-border sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

