import { Link } from "@tanstack/react-router";
import { Archive, BedDouble, ListPlus, Pencil, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";
import { OPENING, RoomOpening, type OpeningState } from "@/components/shared/RoomOpening";
import { cn, formatCedis } from "@/lib/utils";
import { canSeeRates, type UnitStatus } from "@/lib/operations";
import { getStaff } from "@/lib/auth";
import type { Room } from "@/lib/api/units";
import { AmenityList } from "./amenities";

/** The picture for each operational status (same mapping as the front-desk board). */
export const openingForStatus = (s: UnitStatus | undefined): OpeningState =>
  s === "Occupied" || s === "Day Use" || s === "House Use"
    ? "guest"
    : s === "Dirty"
      ? "dirty"
      : s === "Cleaning"
        ? "cleaning"
        : s === "Cleaned"
          ? "inspect"
          : s === "Maintenance" || s === "Out of Service"
            ? "blocked"
            : "ready";

export function RoomCard({ room, status, canEdit }: { room: Room; status?: UnitStatus | undefined; canEdit: boolean }) {
  const state = openingForStatus(status);
  // Housekeeping and Maintenance never see rates (screen rule; see canSeeRates)
  const showRate = canSeeRates(getStaff().roles);
  return (
    <article
      className={cn(
        "relative flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border transition-shadow duration-150 hover:shadow-md",
        !room.active && "bg-hover/60 shadow-none",
      )}
    >
      <div className="flex items-start gap-3.5">
        <RoomOpening state={room.active ? state : "blocked"} size={52} className={cn(!room.active && "opacity-60")} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display truncate text-[22px] leading-tight font-bold">
            <Link
              to="/units/$id"
              params={{ id: room.id }}
              className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-[var(--shell)]/30"
            >
              {room.name}
            </Link>
          </h3>
          <p className="truncate text-[14px] text-muted-foreground">{room.type || "Room"}</p>
          <p className="mt-1 text-[13px] font-semibold text-muted-foreground">
            {room.active ? OPENING[state].word : "Not in use"}
          </p>
        </div>
        {showRate && (
          <div className="text-right">
            {room.rate != null ? (
              <>
                <p className="num text-[20px] leading-tight font-bold">{formatCedis(room.rate)}</p>
                <p className="text-[12.5px] text-muted-foreground">a night</p>
              </>
            ) : (
              <p className="text-[13px] font-semibold text-danger">No rate yet</p>
            )}
          </div>
        )}
      </div>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
        <span className="flex items-center gap-1.5">
          <Users className="size-4 text-muted-foreground" strokeWidth={1.9} aria-hidden />
          Sleeps {room.capacity}
        </span>
        {room.beds && (
          <span className="flex items-center gap-1.5">
            <BedDouble className="size-4 text-muted-foreground" strokeWidth={1.9} aria-hidden />
            {room.beds}
          </span>
        )}
      </p>

      {room.description ? (
        <p className="line-clamp-2 text-[14px] text-muted-foreground">{room.description}</p>
      ) : (
        canEdit && room.active && <p className="text-[14px] text-muted-foreground italic">No description yet.</p>
      )}
      <AmenityList keys={room.amenities} max={4} />

      {canEdit && (
        <div className="relative z-10 mt-auto flex min-h-11 items-center justify-between gap-2 pt-1">
          {!room.active && room.retiredReason ? (
            <span className="min-w-0 truncate text-[13px] text-muted-foreground">{room.retiredReason}</span>
          ) : (
            <span />
          )}
          <Button asChild variant="outline" size="lg" className="h-11">
            <Link to="/units/$id/edit" params={{ id: room.id }}>
              <Pencil aria-hidden /> Edit room
            </Link>
          </Button>
        </div>
      )}
    </article>
  );
}

export function RoomsView({
  rooms,
  statusOf,
  canEdit,
  filtered,
}: {
  /** Rooms to show, already filtered by status and search. */
  rooms: Room[];
  statusOf: (id: string) => UnitStatus | undefined;
  canEdit: boolean;
  /** True when the page has filters on, so "no rooms" means "none match". */
  filtered: boolean;
}) {
  const active = rooms.filter((r) => r.active);
  const retired = rooms.filter((r) => !r.active);
  if (!rooms.length) {
    return filtered ? (
      <EmptyState icon={BedDouble} title="No rooms match" description="Try a different filter." />
    ) : (
      <EmptyState
        icon={BedDouble}
        title="No rooms yet"
        description={canEdit ? "Add your rooms so staff can book them, clean them and charge for them." : "The owner or a manager needs to add the rooms."}
        action={canEdit ? <AddRoomButtons /> : undefined}
      />
    );
  }
  return (
    <div className="grid gap-8">
      {canEdit && active.length < 3 && !filtered && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--ochre-tint)] px-5 py-4 ring-1 ring-[var(--ochre)]/50">
          <p className="max-w-xl text-[15px] font-semibold">
            Only {active.length} {active.length === 1 ? "room is" : "rooms are"} set up. Add the rest, one screen for all of them.
          </p>
          <Button asChild size="lg">
            <Link to="/units/quick-add">
              <ListPlus aria-hidden /> Add several rooms
            </Link>
          </Button>
        </div>
      )}
      {active.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {active.map((r) => (
            <li key={r.id} className="grid">
              <RoomCard room={r} status={statusOf(r.id)} canEdit={canEdit} />
            </li>
          ))}
        </ul>
      )}
      {retired.length > 0 && (
        <section aria-label="Not in use">
          <h2 className="mb-3 flex items-center gap-2 font-display text-[17px] font-bold tracking-[-0.01em]">
            <Archive className="size-5 text-muted-foreground" aria-hidden /> Not in use
            <span className="num text-[14px] font-semibold text-muted-foreground">{retired.length}</span>
          </h2>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {retired.map((r) => (
              <li key={r.id} className="grid">
                <RoomCard room={r} canEdit={canEdit} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function AddRoomButtons() {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <Button asChild size="lg">
        <Link to="/units/new">
          <Plus aria-hidden /> Add a room
        </Link>
      </Button>
      <Button asChild size="lg" variant="outline">
        <Link to="/units/quick-add">
          <ListPlus aria-hidden /> Add several rooms
        </Link>
      </Button>
    </div>
  );
}
