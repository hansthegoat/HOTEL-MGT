import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { format, isBefore, isToday, parseISO, startOfDay } from "date-fns";
import { AlertTriangle, BedDouble, CalendarClock, CircleCheck, Clock, DoorOpen, Hammer, SprayCan } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";
import { SeenMark, useHeldChanges } from "@/components/shared/Changed";
import { OPENING, RoomOpening, StateTag, StateWord, type OpeningState } from "@/components/shared/RoomOpening";
import type { OperationalUnit, UnitStatus } from "@/lib/operations";
import { cn, formatCurrency } from "@/lib/utils";
import { CheckInButton, CheckOutButton, type Reservation } from "./FrontDeskActions";
import { AddExtraButton } from "@/features/extras/AddExtraDialog";

const openingFor: Record<UnitStatus, OpeningState> = {
  Ready: "ready",
  Occupied: "guest",
  "House Use": "guest",
  "Day Use": "guest",
  Dirty: "dirty",
  Cleaning: "cleaning",
  Cleaned: "inspect",
  Maintenance: "blocked",
  "Out of Service": "blocked",
};

const KEY_ORDER: OpeningState[] = ["ready", "guest", "dirty", "cleaning", "inspect", "blocked"];

/** The key to the room openings, in plain words. */
export function OpeningKey({ className }: { className?: string }) {
  return (
    <ul aria-label="What the openings mean" className={cn("flex flex-wrap gap-x-5 gap-y-2.5", className)}>
      {KEY_ORDER.map((s) => (
        <li key={s} className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <StateTag state={s} />
          <span>{OPENING[s].meaning}</span>
        </li>
      ))}
    </ul>
  );
}

/** One card per room: the opening, the number, who is in, a short status line and the one next action. */
export function RoomBoard({ units, reservations }: { units: OperationalUnit[]; reservations: Reservation[] }) {
  // One signature per room, so a state change, a new guest or a new balance holds the card gold
  const rows = useMemo(
    () =>
      units.map((u) => {
        const guest = reservations.find(
          (r) => r.unitId === u.id && (r.status === "Checked In" || (r.status === "Confirmed" && isToday(parseISO(r.checkIn)))),
        );
        return { id: u.id, sig: `${u.status}|${guest?.id ?? ""}|${guest?.status ?? ""}|${guest?.balance ?? 0}` };
      }),
    [units, reservations],
  );
  const held = useHeldChanges("today-rooms", rows, (r) => r.id, (r) => r.sig);

  if (!units.length) return <EmptyState icon={BedDouble} title="No rooms are set up yet" />;

  return (
    <ul className="content-reveal grid grid-cols-[repeat(auto-fill,minmax(min(210px,100%),1fr))] gap-3">
      {units.map((u) => (
        <RoomCard
          key={u.id}
          unit={u}
          reservations={reservations.filter((r) => r.unitId === u.id)}
          changed={held.isChanged(u.id)}
          onSeen={() => held.seen(u.id)}
        />
      ))}
    </ul>
  );
}

function RoomCard({
  unit,
  reservations,
  changed,
  onSeen,
}: {
  unit: OperationalUnit;
  reservations: Reservation[];
  changed: boolean;
  onSeen: () => void;
}) {
  const today = startOfDay(new Date());
  const inHouse = reservations.find((r) => r.status === "Checked In");
  const arriving = reservations.find((r) => r.status === "Confirmed" && isToday(parseISO(r.checkIn)));
  const state = openingFor[unit.status] ?? "ready";
  const leavesToday = inHouse && isToday(parseISO(inHouse.checkOut));
  const overdue = inHouse && isBefore(parseISO(inHouse.checkOut), today);
  const ready = state === "ready";
  const guest = inHouse ?? arriving;
  const owes = inHouse && inHouse.balance > 0 ? inHouse.balance : 0;

  // A short status line: an icon and a word, with tone for problems and work to do
  let line: { icon: LucideIcon; text: string; tone: "bad" | "work" | "calm" };
  if (inHouse) {
    line = overdue
      ? { icon: AlertTriangle, text: `Late, due ${format(parseISO(inHouse.checkOut), "d MMM")}`, tone: "bad" }
      : leavesToday
        ? { icon: DoorOpen, text: "Leaves today", tone: "calm" }
        : { icon: CalendarClock, text: `Leaves ${format(parseISO(inHouse.checkOut), "EEE d MMM")}`, tone: "calm" };
  } else if (arriving) {
    line = ready
      ? { icon: Clock, text: "Arrives today", tone: "calm" }
      : { icon: AlertTriangle, text: "Arrives, not ready", tone: "work" };
  } else if (ready) line = { icon: CircleCheck, text: "Free tonight", tone: "calm" };
  else if (state === "blocked") line = { icon: Hammer, text: "Not for sale", tone: "bad" };
  else if (unit.status === "Cleaning") line = { icon: SprayCan, text: "Being cleaned", tone: "calm" };
  else line = { icon: SprayCan, text: "Free once cleaned", tone: "calm" };
  const LineIcon = line.icon;

  return (
    <li
      className={cn(
        "change-fade flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border",
        changed && "changed",
      )}
    >
      <div className="flex items-center gap-3">
        <RoomOpening state={state} size={52} />
        <div className="min-w-0 flex-1">
          {/* Long names ("Apartment A") wrap to a second line instead of running past the card */}
          <h3
            className="line-clamp-2 font-display text-[24px] leading-[1.1] font-bold [overflow-wrap:anywhere]"
            title={unit.name === unit.type ? unit.name : `${unit.name}, ${unit.type}`}
          >
            {unit.name}
          </h3>
          <StateWord state={state} className="mt-1 block text-[14px]" />
        </div>
      </div>

      <div className="min-w-0">
        <p className={cn("truncate text-[16px] leading-tight font-bold", !guest && "font-normal text-muted-foreground")}>
          {guest ? guest.guest : "No guest"}
        </p>
        <p
          className={cn(
            "mt-1 flex items-center gap-1.5 text-[13px]",
            line.tone === "bad" ? "font-semibold text-danger" : line.tone === "work" ? "font-semibold text-warning" : "text-muted-foreground",
          )}
        >
          <LineIcon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
          <span className="truncate">{line.text}</span>
        </p>
        {owes > 0 && <p className="num mt-1 text-[15px] font-bold text-danger">Owes {formatCurrency(owes)}</p>}
      </div>

      <div className="mt-auto flex flex-col gap-2 [&>a]:w-full [&>button]:w-full">
        {changed && <SeenMark onSeen={onSeen} />}
        {inHouse && (leavesToday || overdue) ? (
          <CheckOutButton r={inHouse} />
        ) : arriving && ready ? (
          <CheckInButton r={arriving} />
        ) : state === "dirty" || state === "cleaning" || state === "inspect" ? (
          <Button asChild variant="outline">
            <Link to="/housekeeping">Housekeeping</Link>
          </Button>
        ) : state === "blocked" ? (
          <Button asChild variant="outline">
            <Link to="/maintenance">See the fault</Link>
          </Button>
        ) : inHouse ? (
          <Button asChild variant="outline">
            <Link to="/reservations/$id" params={{ id: inHouse.id }}>
              Guest bill
            </Link>
          </Button>
        ) : null}
        {inHouse && <AddExtraButton target={{ reservationId: inHouse.id, guest: inHouse.guest, room: unit.name, status: inHouse.status }} />}
      </div>
    </li>
  );
}
