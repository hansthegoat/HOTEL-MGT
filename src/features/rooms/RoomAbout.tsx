import { Link } from "@tanstack/react-router";
import { Archive, BedDouble, Layers, Pencil, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/operations/Primitives";
import { formatCedis } from "@/lib/utils";
import { canSeeRates } from "@/lib/operations";
import { getStaff } from "@/lib/auth";
import type { Room } from "@/lib/api/units";
import { AmenityList } from "./amenities";

/** The room as a guest would hear it: price, beds, description, amenities. Shown on the room page. */
export function RoomAbout({ room, canEdit }: { room: Room; canEdit: boolean }) {
  // Housekeeping and Maintenance never see the price (screen rule; see canSeeRates)
  const showRate = canSeeRates(getStaff().roles);
  return (
    <Section title="About this room">
      {!room.active && (
        <p className="mb-4 flex items-start gap-2 rounded-xl bg-hover px-4 py-3 text-[14.5px] font-semibold">
          <Archive className="mt-0.5 size-4.5 shrink-0" aria-hidden />
          Not in use{room.retiredReason ? `: ${room.retiredReason}` : ""}. It cannot be booked.
        </p>
      )}
      {showRate && (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="num text-[28px] leading-tight font-bold">{room.rate != null ? formatCedis(room.rate) : "No rate yet"}</span>
          {room.rate != null && <span className="text-[14px] text-muted-foreground">a night</span>}
        </p>
      )}
      <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px]">
        <span className="flex items-center gap-1.5">
          <Users className="size-4 text-muted-foreground" strokeWidth={1.9} aria-hidden />
          Sleeps {room.capacity}
        </span>
        <span className="flex items-center gap-1.5">
          <Layers className="size-4 text-muted-foreground" strokeWidth={1.9} aria-hidden />
          Floor {room.floor}
        </span>
        {room.beds && (
          <span className="flex items-center gap-1.5">
            <BedDouble className="size-4 text-muted-foreground" strokeWidth={1.9} aria-hidden />
            {room.beds}
          </span>
        )}
      </p>
      {room.description ? (
        <p className="mt-4 max-w-prose text-[15px] whitespace-pre-line">{room.description}</p>
      ) : (
        <p className="mt-4 text-[14.5px] text-muted-foreground italic">No description yet.</p>
      )}
      <AmenityList keys={room.amenities} className="mt-4" />
      {canEdit && (
        <Button asChild variant="outline" size="lg" className="mt-5">
          <Link to="/units/$id/edit" params={{ id: room.id }}>
            <Pencil aria-hidden /> Edit room
          </Link>
        </Button>
      )}
    </Section>
  );
}
