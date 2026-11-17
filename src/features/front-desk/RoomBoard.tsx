import { Link } from "@tanstack/react-router";
import { format, isBefore, isToday, parseISO, startOfDay } from "date-fns";
import { BedDouble } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";
import { StateStamp, StampTag, type StampState } from "@/components/shared/StateStamp";
import type { OperationalUnit, UnitStatus } from "@/lib/operations";
import { cn, formatCurrency } from "@/lib/utils";
import { CheckInButton, CheckOutButton, type Reservation } from "./FrontDeskActions";

const stampFor: Record<UnitStatus, StampState> = {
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

/** What each stamp means, in plain words, for the key above the board. */
const LEGEND: { state: StampState; meaning: string }[] = [
  { state: "ready", meaning: "can be sold" },
  { state: "guest", meaning: "someone is staying" },
  { state: "dirty", meaning: "needs cleaning" },
  { state: "inspect", meaning: "cleaned, waiting for a check" },
  { state: "blocked", meaning: "broken, do not sell" },
];

/** The key to the stamps, in plain words. */
export function StampLegend({ className }: { className?: string }) {
  return (
    <ul aria-label="What the stamps mean" className={cn("flex flex-wrap gap-x-4 gap-y-2", className)}>
      {LEGEND.map((l) => (
        <li key={l.state} className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <StampTag state={l.state} />
          {l.meaning}
        </li>
      ))}
    </ul>
  );
}

/**
 * The Room Board: the whole inn as Adinkra cloth. One shared hairline grid divides it into squares
 * (the comb lines), each square carries an inner rule, and each room's state is stamped in ink
 * with the one next action for reception.
 */
export function RoomBoard({ units, reservations }: { units: OperationalUnit[]; reservations: Reservation[] }) {
  if (!units.length) return <EmptyState icon={BedDouble} title="No rooms are set up yet" />;

  return (
    <div>
      {/* Left/top rule on the board + right/bottom rule on each square = one shared comb line */}
      <ul className="content-reveal grid grid-cols-[repeat(auto-fill,minmax(min(236px,100%),1fr))] border-t border-l border-comb">
        {units.map((u) => (
          <RoomSquare key={u.id} unit={u} reservations={reservations.filter((r) => r.unitId === u.id)} />
        ))}
      </ul>
      {/* On wide screens the key lives in the side rail (see TodayView), always in view */}
      <StampLegend className="mt-4 lg:hidden" />
    </div>
  );
}

function RoomSquare({ unit, reservations }: { unit: OperationalUnit; reservations: Reservation[] }) {
  const today = startOfDay(new Date());
  const inHouse = reservations.find((r) => r.status === "Checked In");
  const arriving = reservations.find((r) => r.status === "Confirmed" && isToday(parseISO(r.checkIn)));
  const stamp = stampFor[unit.status] ?? "ready";
  const leavesToday = inHouse && isToday(parseISO(inHouse.checkOut));
  const overdue = inHouse && isBefore(parseISO(inHouse.checkOut), today);
  const ready = stamp === "ready";
  const guest = inHouse ?? arriving;

  const subline = inHouse
    ? overdue
      ? `Late: due ${format(parseISO(inHouse.checkOut), "d MMM")}`
      : leavesToday
        ? "Leaves today"
        : `Leaves ${format(parseISO(inHouse.checkOut), "EEE d MMM")}`
    : arriving
      ? ready
        ? "Arrives today"
        : "Arrives · not ready"
      : ready
        ? "Free tonight"
        : stamp === "blocked"
          ? "Not for sale"
          : unit.status === "Cleaning"
            ? "Being cleaned"
            : "Free once cleaned";
  // Late departure is a problem (red-orange); a room not ready yet is work to do (amber)
  const sublineTone = overdue ? "font-semibold text-danger" : arriving && !inHouse && !ready ? "font-semibold text-warning" : "text-muted-foreground";
  const owes = inHouse && inHouse.balance > 0 ? inHouse.balance : 0;

  return (
    <li
      className={cn(
        "flex min-w-0 flex-col border-r border-b border-comb bg-card px-3.5 py-3",
        // inner comb rule, 4px in from the shared line: together they read as the triple comb
        "shadow-[inset_0_0_0_4px_var(--card),inset_0_0_0_5px_var(--comb)]",
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="font-serif text-[23px] leading-none font-semibold text-[var(--brand-maroon)]" title={unit.type}>
            {unit.name}
          </h3>
          {guest && <p className="mt-1.5 truncate font-serif text-[16px] leading-tight font-semibold">{guest.guest}</p>}
          <p className={cn("mt-0.5 truncate text-[13px]", sublineTone)}>{subline}</p>
        </div>
        <StateStamp state={stamp} className="-mr-1 -mt-0.5" />
      </div>

      {/* One row: what is owed (if anything) and the one next action */}
      <div className="mt-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1 pt-2.5 [&>a]:min-w-[110px] [&>a]:flex-1 [&>button]:min-w-[110px] [&>button]:flex-1">
        {owes > 0 && <p className="num mr-auto text-[16px] font-bold text-warning">Owes {formatCurrency(owes)}</p>}
        {inHouse && (leavesToday || overdue) ? (
          <CheckOutButton r={inHouse} />
        ) : arriving && ready ? (
          <CheckInButton r={arriving} />
        ) : stamp === "dirty" || stamp === "cleaning" || stamp === "inspect" ? (
          <Button asChild variant="outline">
            <Link to="/housekeeping">Housekeeping</Link>
          </Button>
        ) : stamp === "blocked" ? (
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
      </div>
    </li>
  );
}
