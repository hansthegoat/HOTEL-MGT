import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { staffNav } from "./nav";
import { getStaff } from "@/lib/auth";
import { canVisitAny } from "@/lib/operations";
import { getReservations } from "@/lib/api/reservations";
import { getUnits } from "@/lib/api/operations";
import { User, BedDouble } from "lucide-react";

/** Searches live Supabase data and links only to screens the person may open. */
export function CommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const navigate = useNavigate();
  const { roles } = getStaff();
  const canSeeBookings = canVisitAny(roles, "/reservations");
  const canSeeUnits = canVisitAny(roles, "/units");
  const reservations = useQuery({
    queryKey: ["reservations"],
    queryFn: getReservations,
    enabled: open && canSeeBookings,
  });
  const units = useQuery({ queryKey: ["units"], queryFn: getUnits, enabled: open && canSeeUnits });
  const go = (to: string) => {
    onOpenChange(false);
    navigate({ to });
  };
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search reservations, guests, units..." />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Navigate">
          {staffNav().map((n) => (
            <CommandItem key={n.to} value={`nav ${n.title}`} onSelect={() => go(n.to)}>
              <n.icon strokeWidth={1.5} /> {n.title}
            </CommandItem>
          ))}
        </CommandGroup>
        {canSeeBookings && (
          <CommandGroup heading="Reservations">
            {(reservations.data ?? []).map((r) => (
              <CommandItem
                key={r.id}
                value={`${r.guest} ${r.id} ${r.unitName} ${r.guestPhone}`}
                onSelect={() => {
                  onOpenChange(false);
                  navigate({ to: "/reservations/$id", params: { id: r.id } });
                }}
              >
                <User strokeWidth={1.5} />
                <span className="flex-1">{r.guest}</span>
                <span className="num text-[12px] text-muted-foreground">
                  {r.id.substring(0, 8).toUpperCase()}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {canSeeUnits && (
          <CommandGroup heading="Units">
            {(units.data ?? []).map((u) => (
              <CommandItem
                key={u.id}
                value={`unit ${u.name} ${u.type}`}
                onSelect={() => {
                  onOpenChange(false);
                  navigate({ to: "/units/$id", params: { id: u.id } });
                }}
              >
                <BedDouble strokeWidth={1.5} />
                <span className="flex-1">{u.name}</span>
                <span className="text-[12px] text-muted-foreground">{u.type}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
