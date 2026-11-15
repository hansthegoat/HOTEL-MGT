import { useNavigate } from "@tanstack/react-router";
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
import { isManager, visibleUnits } from "@/lib/operations";
import { getOperations } from "@/lib/mock-data";
import { getReservations, unitById } from "@/lib/mock-data";
import { User, BedDouble } from "lucide-react";

export function CommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const navigate = useNavigate();
  const staff = getStaff();
  const rs = isManager(staff.role) ? getReservations() : [];
  const guests = Array.from(new Map(rs.map((r) => [r.guest, r])).values());
  const go = (to: string) => {
    onOpenChange(false);
    navigate({ to });
  };
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search guests, reservations, units..." />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Navigate">
          {staffNav().map((n) => (
            <CommandItem key={n.to} value={`nav ${n.title}`} onSelect={() => go(n.to)}>
              <n.icon strokeWidth={1.5} /> {n.title}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Guests">
          {guests.map((r) => (
            <CommandItem
              key={r.guest}
              value={`${r.guest} ${r.code} ${r.phone}`}
              onSelect={() => go("/front-desk")}
            >
              <User strokeWidth={1.5} />
              <span className="flex-1">{r.guest}</span>
              <span className="num text-[12px] text-muted-foreground">{r.code}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Units">
          {visibleUnits(getOperations(), staff.role, staff.name).map(({ id }) => (
            <CommandItem
              key={id}
              value={`unit ${unitById(id).name} ${unitById(id).type}`}
              onSelect={() => {
                onOpenChange(false);
                navigate({ to: "/units/$id", params: { id } });
              }}
            >
              <BedDouble strokeWidth={1.5} />
              <span className="flex-1">{unitById(id).name}</span>
              <span className="text-[12px] text-muted-foreground">{unitById(id).type}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
