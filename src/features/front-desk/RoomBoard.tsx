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

/**
 * The Room Board: the whole inn as Adinkra cloth. Each room is a square framed by fine triple
 * "comb" lines, its state stamped in ink, with the one next action for reception.
 */
export function RoomBoard({ units, reservations }: { units: OperationalUnit[]; reservations: Reservation[] }) {
  if (!units.length) return <EmptyState icon={BedDouble} title="No rooms are set up yet" />;

  return (
    <div>
      <ul aria-label="Stamp meanings" className="mb-5 flex flex-wrap gap-2">
        {(["ready", "guest", "dirty", "blocked"] as const).map((s) => (
          <li key={s}>
            <StampTag state={s} />
          </li>
        ))}
      </ul>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(232px,100%),1fr))] gap-[22px] p-[8px]">
        {units.map((u) => (
          <RoomSquare key={u.id} unit={u} reservations={reservations.filter((r) => r.unitId === u.id)} />
        ))}
      </ul>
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

  return (
    <li
      className={cn(
        "flex min-h-[200px] min-w-0 flex-col rounded-[2px] bg-card p-4",
        // Adinkra comb lines: border, an outline 3px out, and a ring 7px out
        "border border-comb outline-1 outline-offset-[3px] outline-comb outline-solid",
        "shadow-[0_0_0_6px_var(--background),0_0_0_7px_var(--comb)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-[28px] leading-[1.05] font-semibold text-[var(--brand-maroon)]">
            {unit.name}
          </h3>
          {unit.type && <p className="mt-1 truncate text-[13px] text-muted-foreground">{unit.type}</p>}
        </div>
        <StateStamp state={stamp} size={76} className="-mr-1 -mt-1" />
      </div>

      <div className="mt-3 flex-1 text-[14px]">
        {inHouse ? (
          <>
            <p className="truncate font-semibold">{inHouse.guest}</p>
            <p className={cn("mt-0.5 text-[13px]", overdue ? "font-semibold text-danger" : "text-muted-foreground")}>
              {overdue
                ? `Should have left ${format(parseISO(inHouse.checkOut), "d MMM")}`
                : leavesToday
                  ? "Leaves today"
                  : `Leaves ${format(parseISO(inHouse.checkOut), "EEE d MMM")}`}
            </p>
            {inHouse.balance > 0 && (
              <p className="num mt-0.5 text-[13px] font-semibold text-warning">Owes {formatCurrency(inHouse.balance)}</p>
            )}
          </>
        ) : arriving ? (
          <>
            <p className="truncate font-semibold">{arriving.guest}</p>
            <p className={cn("mt-0.5 text-[13px]", ready ? "text-muted-foreground" : "font-semibold text-warning")}>
              {ready ? "Arrives today" : "Arrives today · room not ready yet"}
            </p>
          </>
        ) : (
          <p className="text-muted-foreground">
            {ready ? "Free tonight" : stamp === "blocked" ? "Not for sale until fixed" : "Free once cleaned"}
          </p>
        )}
      </div>

      <div className="mt-4">
        {inHouse && (leavesToday || overdue) ? (
          <CheckOutButton r={inHouse} className="w-full" />
        ) : arriving && ready ? (
          <CheckInButton r={arriving} className="w-full" />
        ) : stamp === "dirty" || stamp === "cleaning" || stamp === "inspect" ? (
          <Button asChild variant="outline" className="w-full">
            <Link to="/housekeeping">Housekeeping</Link>
          </Button>
        ) : stamp === "blocked" ? (
          <Button asChild variant="outline" className="w-full">
            <Link to="/maintenance">See the fault</Link>
          </Button>
        ) : inHouse ? (
          <Button asChild variant="outline" className="w-full">
            <Link to="/reservations/$id" params={{ id: inHouse.id }}>
              Guest bill
            </Link>
          </Button>
        ) : null}
      </div>
    </li>
  );
}
