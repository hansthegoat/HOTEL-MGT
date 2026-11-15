import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader } from "@/components/shared/PageHeader";
import { formatCurrency } from "@/lib/utils";
import { useOperations } from "./use-operations";
import {
  DataTable,
  QueryState,
  OperationalPill,
  Section,
} from "@/components/operations/Primitives";
const types = [
  {
    name: "Deluxe Room",
    capacity: "2 / 3",
    rate: 480,
    count: 5,
    description: "A private guest room with a comfortable double bed and en-suite bathroom.",
    amenities: "Air conditioning · Wi-Fi · Desk · Private bathroom",
  },
  {
    name: "Studio",
    capacity: "2 / 2",
    rate: 520,
    count: 3,
    description: "An open-plan studio with a kitchenette and generous living space.",
    amenities: "Kitchenette · Air conditioning · Wi-Fi · Dining space",
  },
  {
    name: "One-Bedroom Apartment",
    capacity: "2 / 4",
    rate: 640,
    count: 3,
    description: "A serviced apartment with a separate bedroom and living area.",
    amenities: "Kitchen · Living room · Wi-Fi · Air conditioning",
  },
];
export function UnitTypesPage() {
  const [selected, setSelected] = useState<(typeof types)[number]>();
  const q = useOperations();
  return (
    <>
      <PageHeader
        title="Unit types"
        subtitle="3 categories"
        actions={
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button disabled>New unit type</Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Available in Settings</TooltipContent>
          </Tooltip>
        }
      />
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()} view="Table">
        <DataTable
          headers={[
            "Name",
            "Capacity (base / max)",
            "Base rate",
            "Units in use",
            "Website visibility",
            "",
          ]}
        >
          {types.map((t) => (
            <tr key={t.name}>
              <td>
                <Button variant="link" onClick={() => setSelected(t)}>
                  {t.name}
                </Button>
              </td>
              <td className="num">{t.capacity}</td>
              <td className="num">{formatCurrency(t.rate)}</td>
              <td className="num">{t.count}</td>
              <td>
                <OperationalPill status="Public" />
              </td>
              <td>
                <Button variant="ghost" disabled aria-label="Unit type actions">
                  …
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
      </QueryState>
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(undefined)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[440px]">
          <SheetHeader>
            <SheetTitle className="font-serif text-[28px] font-normal">{selected?.name}</SheetTitle>
            <SheetDescription>{selected?.description}</SheetDescription>
          </SheetHeader>
          <Section title="Amenities">
            <p>{selected?.amenities}</p>
          </Section>
          <Section title="Rate notes">
            <p className="num">{formatCurrency(selected?.rate ?? 0)} per night</p>
            <p className="mt-2 text-muted-foreground">
              Base occupancy included; additional guest charges are set in Settings.
            </p>
          </Section>
          <Button variant="secondary" asChild>
            <Link to="/settings">Edit in Settings</Link>
          </Button>
        </SheetContent>
      </Sheet>
    </>
  );
}
