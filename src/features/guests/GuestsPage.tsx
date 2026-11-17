import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { differenceInCalendarDays, format, isBefore, parseISO, startOfDay } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CalendarCheck2,
  CalendarPlus,
  ChevronRight,
  History,
  LogIn,
  Mail,
  Phone,
  Search,
  SearchX,
  Users,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { useShake } from "@/components/motion/useShake";
import { Panel } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { RoomOpening } from "@/components/shared/RoomOpening";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/lib/supabase";
import { getUnits } from "@/lib/api/operations";
import { createReservation } from "@/lib/api/reservations";
import { friendlyError } from "@/lib/errors";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ data */

export interface GuestRow {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  created_at: string;
}

export interface StayRow {
  id: string;
  guest_id: string;
  status: string;
  check_in: string;
  check_out: string;
  balance: number;
  unit: { name: string } | null;
}

export interface GuestsData {
  guests: GuestRow[];
  reservations: StayRow[];
}

async function loadGuests(): Promise<GuestsData> {
  const { data: guests, error: gError } = await supabase.from("guests").select("*");
  if (gError) throw gError;
  const { data: reservations, error: rError } = await supabase.from("reservations").select("*, unit:units(name)");
  if (rError) throw rError;
  return { guests: guests as GuestRow[], reservations: reservations as unknown as StayRow[] };
}

const useGuestsData = () => useQuery({ queryKey: ["guests"], queryFn: loadGuests });

/* --------------------------------------------------------------- helpers */

const num = (n: number) => new Intl.NumberFormat("en-GH", { maximumFractionDigits: 2 }).format(n);
const cedis = (n: number) => `GH₵ ${num(n)}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) => format(parseISO(iso), "EEE d MMM");
const range = (r: { check_in: string; check_out: string }) => `${day(r.check_in)} to ${day(r.check_out)}`;
const nightsOf = (r: { check_in: string; check_out: string }) => differenceInCalendarDays(parseISO(r.check_out), parseISO(r.check_in));
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

type GuestState = "staying" | "arriving" | "past";

/** Where a guest is with us right now, and the stay that proves it. */
function standing(stays: StayRow[]): { state: GuestState; stay: StayRow | undefined } {
  const inHouse = stays.find((r) => r.status === "checked_in");
  if (inHouse) return { state: "staying", stay: inHouse };
  const today = startOfDay(new Date());
  const next = stays
    .filter((r) => (r.status === "confirmed" || r.status === "pending_payment") && !isBefore(parseISO(r.check_out), today))
    .sort((a, b) => a.check_in.localeCompare(b.check_in))[0];
  if (next) return { state: "arriving", stay: next };
  const last = [...stays].sort((a, b) => b.check_in.localeCompare(a.check_in))[0];
  return { state: "past", stay: last };
}

const STATE: Record<GuestState, { word: string; icon: LucideIcon; tone: string }> = {
  staying: { word: "Staying now", icon: BedDouble, tone: "bg-[#e7ecfc] text-[var(--guest)]" },
  arriving: { word: "Arriving", icon: LogIn, tone: "bg-[#e3f4ec] text-[var(--verd)]" },
  past: { word: "Past guest", icon: History, tone: "bg-hover text-muted-foreground" },
};

function GuestTag({ state }: { state: GuestState }) {
  const { word, icon: Icon, tone } = STATE[state];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold whitespace-nowrap", tone)}>
      <Icon className="size-4" strokeWidth={2.2} aria-hidden />
      {word}
    </span>
  );
}

const STAY_WORD: Record<string, { word: string; tone: string }> = {
  checked_in: { word: "Staying now", tone: "bg-[#e7ecfc] text-[var(--guest)]" },
  confirmed: { word: "Booked", tone: "bg-[#e3f4ec] text-[var(--verd)]" },
  pending_payment: { word: "Waiting for payment", tone: "bg-[#fbf0dc] text-[var(--ochre-ink)]" },
  checked_out: { word: "Checked out", tone: "bg-hover text-muted-foreground" },
  cancelled: { word: "Cancelled", tone: "bg-[#fbe6e6] text-[var(--danger)]" },
  no_show: { word: "Did not arrive", tone: "bg-[#fbe6e6] text-[var(--danger)]" },
};
function StayPill({ status }: { status: string }) {
  const s = STAY_WORD[status] ?? { word: status.replace(/_/g, " "), tone: "bg-hover text-muted-foreground" };
  return <span className={cn("inline-flex rounded-full px-2.5 py-1 text-[12.5px] font-bold whitespace-nowrap", s.tone)}>{s.word}</span>;
}

/* ------------------------------------------------------------ guest list */

export function GuestsPage() {
  const q = useGuestsData();
  return <GuestsListView data={q.data} loading={q.isPending} error={q.isError} onRetry={() => q.refetch()} />;
}

interface ListItem {
  guest: GuestRow;
  state: GuestState;
  stay: StayRow | undefined;
}

export function GuestsListView({
  data,
  loading,
  error,
  onRetry,
}: {
  data: GuestsData | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const [search, setSearch] = useState("");

  const items = useMemo<ListItem[]>(() => {
    if (!data) return [];
    const by = new Map<string, StayRow[]>();
    for (const r of data.reservations) by.set(r.guest_id, [...(by.get(r.guest_id) ?? []), r]);
    const order: Record<GuestState, number> = { staying: 0, arriving: 1, past: 2 };
    return data.guests
      .map((guest) => ({ guest, ...standing(by.get(guest.id) ?? []) }))
      .sort(
        (a, b) =>
          order[a.state] - order[b.state] ||
          (a.state === "arriving"
            ? (a.stay?.check_in ?? "").localeCompare(b.stay?.check_in ?? "")
            : (b.stay?.check_in ?? "").localeCompare(a.stay?.check_in ?? "")) ||
          a.guest.full_name.localeCompare(b.guest.full_name),
      );
  }, [data]);

  const term = search.trim().toLowerCase();
  const digits = term.replace(/\D/g, "");
  const rows = items.filter(({ guest: g }) => {
    if (!term) return true;
    if (g.full_name.toLowerCase().includes(term)) return true;
    if (g.email?.toLowerCase().includes(term)) return true;
    return digits.length > 0 && (g.phone ?? "").replace(/\D/g, "").includes(digits);
  });

  const staying = items.filter((i) => i.state === "staying").length;
  const arriving = items.filter((i) => i.state === "arriving").length;

  return (
    <PageTransition>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="font-display text-[34px] leading-none font-bold">Guests</h1>
          <p className="mt-2 text-[15px] text-muted-foreground">Everyone who has stayed or booked with us.</p>
        </div>
        {data && (
          <ul aria-label="Guests in numbers" className="flex flex-wrap gap-2.5">
            <CountChip icon={BedDouble} tone="bg-[#e7ecfc] text-[var(--guest)]" value={staying} label="staying now" />
            <CountChip icon={LogIn} tone="bg-[#e3f4ec] text-[var(--verd)]" value={arriving} label="arriving" />
          </ul>
        )}
      </header>

      <Panel title="All guests" icon={Users}>
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            inputMode="search"
            aria-label="Search guests by name or phone"
            placeholder="Search by name or phone number"
            className="h-12 rounded-xl pl-12 text-[16px] md:text-[16px]"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {error ? (
          <ErrorAlert message="The guest list could not be loaded." onRetry={onRetry} />
        ) : loading ? (
          <div className="grid gap-3" aria-hidden>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-[72px] w-full rounded-xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={Users} title="No guests yet. They appear here when you make a booking." />
        ) : rows.length === 0 ? (
          <EmptyState icon={SearchX} title={`Nobody matches "${search.trim()}". Check the spelling or the number.`} />
        ) : (
          <div className="content-reveal overflow-hidden rounded-xl ring-1 ring-border">
            <div className="hidden grid-cols-[1.3fr_1.5fr_150px_24px] gap-4 bg-hover px-4 py-2.5 text-[13px] font-semibold text-muted-foreground md:grid">
              <span>Guest</span>
              <span>Stay</span>
              <span>Status</span>
              <span />
            </div>
            <ul>
              {rows.map(({ guest: g, state, stay }) => (
                <li key={g.id} className="border-t border-border first:border-t-0 md:first:border-t">
                  <Link
                    to="/guests/$id"
                    params={{ id: g.id }}
                    className="grid min-h-[72px] grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3.5 transition-colors duration-150 hover:bg-hover active:bg-hover md:grid-cols-[1.3fr_1.5fr_150px_24px] md:gap-4 md:py-3"
                  >
                    <span className="min-w-0">
                      <b className="block truncate text-[16px] font-semibold">{g.full_name}</b>
                      <span className="num block truncate text-[14px] text-muted-foreground">{g.phone || "No phone number"}</span>
                    </span>
                    <ChevronRight className="size-5 text-muted-foreground md:order-4" aria-hidden />
                    <span className="col-span-2 text-[14px] md:order-2 md:col-span-1">
                      <StayLine state={state} stay={stay} />
                    </span>
                    <span className="col-span-2 md:order-3 md:col-span-1">
                      <GuestTag state={state} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
    </PageTransition>
  );
}

function StayLine({ state, stay }: { state: GuestState; stay: StayRow | undefined }) {
  if (!stay) return <span className="text-muted-foreground">No stays yet</span>;
  return (
    <span className="block">
      <span className="block font-semibold">
        {state === "past" ? "Last stay: " : ""}
        {stay.unit?.name ?? "Room not set"}
      </span>
      <span className="num block text-muted-foreground">{range(stay)}</span>
    </span>
  );
}

function CountChip({ icon: Icon, tone, value, label }: { icon: LucideIcon; tone: string; value: number; label: string }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-card py-2 pr-5 pl-2 shadow-sm ring-1 ring-border">
      <span className={cn("grid size-10 place-items-center rounded-xl", tone)}>
        <Icon className="size-5" strokeWidth={2} aria-hidden />
      </span>
      <span className="flex items-baseline gap-1.5">
        <b className="font-display num text-[24px] leading-none font-bold">{value}</b>
        <span className="text-[14px] text-muted-foreground">{label}</span>
      </span>
    </li>
  );
}

/* --------------------------------------------------------- guest profile */

export function GuestDetailPage({ id }: { id: string }) {
  const [book, setBook] = useState(false);
  const qc = useQueryClient();
  const q = useGuestsData();
  const guest = q.data?.guests.find((g) => g.id === id);
  return (
    <>
      <GuestProfileView
        guest={guest}
        stays={q.data?.reservations.filter((r) => r.guest_id === id) ?? []}
        loading={q.isPending}
        error={q.isError}
        onRetry={() => q.refetch()}
        onBook={() => setBook(true)}
      />
      {guest && (
        <BookingDialog open={book} onClose={() => setBook(false)} guestId={guest.id} guestName={guest.full_name} onSuccess={() => qc.invalidateQueries()} />
      )}
    </>
  );
}

export function GuestProfileView({
  guest,
  stays,
  loading,
  error,
  onRetry,
  onBook,
}: {
  guest: GuestRow | undefined;
  stays: StayRow[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onBook: () => void;
}) {
  const back = (
    <Link
      to="/guests"
      className="mb-4 inline-flex min-h-11 items-center gap-1.5 rounded-md text-[15px] font-semibold text-[var(--guest)] underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden /> All guests
    </Link>
  );

  if (error)
    return (
      <PageTransition>
        {back}
        <ErrorAlert message="This guest could not be loaded." onRetry={onRetry} />
      </PageTransition>
    );
  if (loading)
    return (
      <PageTransition>
        {back}
        <div className="grid gap-5" aria-hidden>
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </PageTransition>
    );
  if (!guest)
    return (
      <PageTransition>
        {back}
        <Panel title="Guest not found" icon={Users}>
          <EmptyState icon={Users} title="We could not find this guest. Go back to the list and pick them again." />
        </Panel>
      </PageTransition>
    );

  const { state, stay } = standing(stays);
  const current = state !== "past" ? stay : undefined;
  const history = [...stays].sort((a, b) => b.check_in.localeCompare(a.check_in));
  const owing = stays.filter((r) => r.balance > 0 && r.status !== "cancelled");
  const owed = owing.reduce((s, r) => s + r.balance, 0);

  return (
    <PageTransition>
      {back}
      <div className="grid gap-5 pb-10">
        <section className="flex flex-wrap items-center gap-x-6 gap-y-5 rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border sm:p-6">
          <span
            aria-hidden
            className="font-display grid size-16 shrink-0 place-items-center rounded-2xl bg-[#fbf0dc] text-[24px] font-bold text-[var(--ochre-ink)] sm:size-20 sm:text-[30px]"
          >
            {initials(guest.full_name)}
          </span>
          <div className="min-w-0 flex-1 basis-60">
            <h1 className="font-display text-[28px] leading-tight font-bold break-words sm:text-[34px]">{guest.full_name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]">
              {guest.phone ? (
                <a href={`tel:${guest.phone}`} className="num inline-flex min-h-9 items-center gap-2 font-semibold hover:underline">
                  <Phone className="size-4 text-muted-foreground" aria-hidden /> {guest.phone}
                </a>
              ) : (
                <span className="inline-flex min-h-9 items-center gap-2 text-muted-foreground">
                  <Phone className="size-4" aria-hidden /> No phone number
                </span>
              )}
              {guest.email && (
                <a href={`mailto:${guest.email}`} className="inline-flex min-h-9 min-w-0 items-center gap-2 hover:underline">
                  <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{guest.email}</span>
                </a>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <GuestTag state={state} />
              <span className="text-[14px] text-muted-foreground">Guest since {format(parseISO(guest.created_at), "d MMM yyyy")}</span>
            </div>
          </div>
          <Button size="lg" className="h-14 w-full px-6 text-[16px] sm:w-auto" onClick={onBook}>
            <CalendarPlus className="size-5" aria-hidden /> New booking
          </Button>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
          <div className="grid gap-5">
            {current && (
              <Panel title={state === "staying" ? "Staying now" : "Next stay"} icon={state === "staying" ? BedDouble : CalendarCheck2}>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-xl bg-hover/60 p-4 ring-1 ring-border">
                  <RoomOpening state={state === "staying" ? "guest" : "ready"} size={52} />
                  <div className="min-w-0 flex-1 basis-48">
                    <b className="font-display block text-[22px] leading-tight font-bold">{current.unit?.name ?? "Room not set"}</b>
                    <span className="num mt-1 block text-[15px]">{range(current)}</span>
                    <span className="mt-0.5 block text-[14px] text-muted-foreground">{plural(nightsOf(current), "night", "nights")}</span>
                  </div>
                  <Button asChild size="lg" variant={state === "staying" ? "outline" : "default"} className="w-full sm:w-auto">
                    <Link to="/reservations/$id" params={{ id: current.id }}>
                      Open booking <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                </div>
              </Panel>
            )}

            <Panel title="Stay history" icon={History}>
              {history.length === 0 ? (
                <EmptyState icon={History} title="No stays yet. Make the first booking with the button above." />
              ) : (
                <ul className="content-reveal overflow-hidden rounded-xl ring-1 ring-border">
                  {history.map((r) => (
                    <li key={r.id} className="border-t border-border first:border-t-0">
                      <Link
                        to="/reservations/$id"
                        params={{ id: r.id }}
                        className="grid min-h-[72px] grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 transition-colors duration-150 hover:bg-hover active:bg-hover"
                      >
                        <span className="min-w-0">
                          <b className="block truncate text-[16px] font-semibold">{r.unit?.name ?? "Room not set"}</b>
                          <span className="num block text-[14px] text-muted-foreground">
                            {range(r)} · {plural(nightsOf(r), "night", "nights")}
                          </span>
                        </span>
                        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                        <span className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <StayPill status={r.status} />
                          {r.balance > 0 && r.status !== "cancelled" && (
                            <span className="num text-[13.5px] font-bold text-danger">Owes {cedis(r.balance)}</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel title="Money" icon={AlertTriangle}>
            {owed > 0 ? (
              <>
                <p className="text-[15px] text-muted-foreground">Still owed by this guest</p>
                <p className="font-display num mt-1 text-[36px] leading-tight font-extrabold text-danger">{cedis(owed)}</p>
                <ul className="mt-4 grid gap-2">
                  {owing.map((r) => (
                    <li key={r.id}>
                      <Link
                        to="/reservations/$id"
                        params={{ id: r.id }}
                        className="flex min-h-14 items-center justify-between gap-3 rounded-xl px-4 py-2 ring-1 ring-border transition-colors duration-150 hover:bg-hover"
                      >
                        <span className="min-w-0 text-[14px]">
                          <b className="block truncate">{r.unit?.name ?? "Room not set"}</b>
                          <span className="num text-muted-foreground">{day(r.check_in)}</span>
                        </span>
                        <b className="num text-[15px]">{cedis(r.balance)}</b>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="flex items-center gap-3 rounded-xl bg-[#e3f4ec] px-4 py-4 text-[15px] font-semibold text-[var(--verd)]">
                <RoomOpening state="ready" size={32} /> This guest owes nothing.
              </p>
            )}
          </Panel>
        </div>
      </div>
    </PageTransition>
  );
}

/* ------------------------------------------------------- booking dialog */

export function BookingDialog({
  open,
  onClose,
  guestId,
  guestName,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  guestId: string;
  guestName: string;
  onSuccess: () => void;
}) {
  const nav = useNavigate();
  const { data: units } = useQuery({ queryKey: ["units"], queryFn: getUnits });
  const [pending, setPending] = useState(false);
  const requestId = useRef(crypto.randomUUID());

  return (
    <BookingDialogView
      open={open}
      guestName={guestName}
      units={units?.map((u) => ({ id: u.id, name: u.name, type: u.type }))}
      pending={pending}
      onCancel={onClose}
      onSave={async ({ unitId, checkIn, checkOut }) => {
        setPending(true);
        try {
          // One database function creates the reservation and an EMPTY folio. It posts no room
          // charge: the night audit charges one night at a time. The request id makes a
          // double tap or retry return the first booking instead of creating a second.
          const newRes = await createReservation({ requestId: requestId.current, unitId, checkIn, checkOut, guestId }).then((r) => ({
            id: r.reservation_id,
          }));
          requestId.current = crypto.randomUUID();

          toast.success("Booking saved");
          onSuccess();
          nav({ to: "/reservations/$id", params: { id: newRes.id } });
          onClose();
        } catch (err) {
          toast.error("Could not book", { description: friendlyError(err) });
        } finally {
          setPending(false);
        }
      }}
    />
  );
}

export interface BookingChoice {
  unitId: string;
  checkIn: string;
  checkOut: string;
}

const selectClass =
  "h-12 w-full rounded-lg border border-input font-normal bg-card px-3 text-[16px] shadow-sm transition-[border-color,box-shadow] duration-150 ease-out hover:border-foreground/25 focus-visible:border-[var(--shell)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--shell)]/15 aria-[invalid=true]:border-danger";
const dateClass = "h-12 rounded-lg font-normal text-[16px] md:text-[16px]";

/** Pick a room and dates, read them back, then save. Props-driven so it can be previewed. */
export function BookingDialogView({
  open,
  guestName,
  units,
  pending,
  initialStep = "pick",
  onCancel,
  onSave,
}: {
  open: boolean;
  guestName: string;
  units: { id: string; name: string; type: string }[] | undefined;
  pending: boolean;
  initialStep?: "pick" | "check";
  onCancel: () => void;
  onSave: (c: BookingChoice) => void;
}) {
  const [step, setStep] = useState<"pick" | "check">(initialStep);
  const [unitId, setUnitId] = useState(initialStep === "check" ? (units?.[0]?.id ?? "") : "");
  const [checkIn, setCheckIn] = useState(initialStep === "check" ? format(new Date(), "yyyy-MM-dd") : "");
  const [checkOut, setCheckOut] = useState(initialStep === "check" ? format(new Date(Date.now() + 3 * 864e5), "yyyy-MM-dd") : "");
  const [errors, setErrors] = useState<{ unit?: string; from?: string; to?: string }>({});
  const [formRef, shake] = useShake<HTMLDivElement>();

  const unit = units?.find((u) => u.id === unitId);
  const nights = checkIn && checkOut ? differenceInCalendarDays(parseISO(checkOut), parseISO(checkIn)) : 0;

  const close = () => {
    if (pending) return;
    setStep("pick");
    setErrors({});
    onCancel();
  };

  const review = () => {
    const e: typeof errors = {};
    if (!unitId) e.unit = "Choose a room.";
    if (!checkIn) e.from = "Choose the day the guest arrives.";
    if (!checkOut) e.to = "Choose the day the guest leaves.";
    else if (checkIn && !(checkOut > checkIn)) e.to = "The leaving day must be after the arriving day.";
    setErrors(e);
    if (Object.keys(e).length) {
      shake();
      return;
    }
    setStep("check");
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">{step === "pick" ? "New booking" : "Check before you save"}</DialogTitle>
          <DialogDescription>
            {step === "pick" ? `Pick a room and the days for ${guestName}.` : "Read this back to the guest. Is it right?"}
          </DialogDescription>
        </DialogHeader>

        {step === "pick" ? (
          <div ref={formRef} className="px-6 pt-5 pb-6">
            <form
              className="grid gap-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                review();
              }}
            >
              <label className="grid gap-1.5 text-[14px] font-bold">
                Room
                <select className={selectClass} value={unitId} aria-invalid={Boolean(errors.unit)} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">{units ? "Choose a room" : "Loading rooms…"}</option>
                  {units?.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {u.type}
                    </option>
                  ))}
                </select>
                {errors.unit && <FieldError>{errors.unit}</FieldError>}
              </label>
              <label className="grid gap-1.5 text-[14px] font-bold">
                Guest arrives
                <Input type="date" className={dateClass} value={checkIn} aria-invalid={Boolean(errors.from)} onChange={(e) => setCheckIn(e.target.value)} />
                {errors.from && <FieldError>{errors.from}</FieldError>}
              </label>
              <label className="grid gap-1.5 text-[14px] font-bold">
                Guest leaves
                <Input type="date" className={dateClass} value={checkOut} aria-invalid={Boolean(errors.to)} onChange={(e) => setCheckOut(e.target.value)} />
                {errors.to && <FieldError>{errors.to}</FieldError>}
              </label>
              <p className="text-[13px] text-muted-foreground">A room that is already booked for those days cannot be saved.</p>
              <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
                <Button type="button" size="lg" variant="outline" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" size="lg">
                  Next: check details
                </Button>
              </div>
            </form>
          </div>
        ) : (
          <>
            <div className="surface-brand mx-6 mt-5 flex items-center gap-4 rounded-xl px-5 py-4">
              <RoomOpening state="guest" size={52} />
              <div className="min-w-0">
                <span className="block text-[13.5px] font-semibold text-muted-foreground">Room</span>
                <span className="font-display block truncate text-[30px] leading-tight font-extrabold tracking-[-0.02em]">{unit?.name}</span>
              </div>
            </div>
            <dl className="mx-6 mt-3 grid grid-cols-[auto_1fr] text-[15px]">
              <dt className="py-2.5 pr-5 text-muted-foreground">Guest</dt>
              <dd className="py-2.5 font-bold">{guestName}</dd>
              <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Arrives</dt>
              <dd className="num border-t border-border py-2.5 font-bold">{day(checkIn)}</dd>
              <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Leaves</dt>
              <dd className="num border-t border-border py-2.5 font-bold">{day(checkOut)}</dd>
              <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Nights</dt>
              <dd className="num border-t border-border py-2.5 font-bold">{nights}</dd>
            </dl>
            <p className="mx-6 mt-2 text-[13px] text-muted-foreground">No money is taken now. Charges are added each night.</p>
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 px-6 pt-4 pb-6">
              <Button type="button" size="lg" variant="outline" onClick={() => setStep("pick")} disabled={pending}>
                Change
              </Button>
              <Button type="button" size="lg" disabled={pending} onClick={() => onSave({ unitId, checkIn, checkOut })}>
                <TextSwap>{pending ? "Saving…" : "Save booking"}</TextSwap>
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FieldError({ children }: { children: string }) {
  return (
    <span role="alert" className="flex items-center gap-1.5 text-[13.5px] font-semibold text-danger">
      <AlertTriangle className="size-4 shrink-0" aria-hidden /> {children}
    </span>
  );
}
