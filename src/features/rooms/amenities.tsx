import {
  Armchair, Car, Check, CookingPot, Coffee, DoorOpen, Fan, Laptop, Refrigerator, ShowerHead, Shirt, Snowflake, Tv, Wifi,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AMENITIES, amenityLabel } from "./room-form";

const ICONS: Record<string, LucideIcon> = {
  wifi: Wifi,
  ac: Snowflake,
  fan: Fan,
  tv: Tv,
  fridge: Refrigerator,
  hot_water: ShowerHead,
  desk: Laptop,
  balcony: DoorOpen,
  kitchenette: CookingPot,
  wardrobe: Shirt,
  parking: Car,
  breakfast: Coffee,
};

export const amenityIcon = (key: string): LucideIcon => ICONS[key] ?? Armchair;

/** What the room has, icon and words together (never an icon alone). */
export function AmenityList({ keys, max, className }: { keys: string[]; max?: number; className?: string }) {
  const shown = max ? keys.slice(0, max) : keys;
  const more = keys.length - shown.length;
  if (!keys.length) return null;
  return (
    <ul className={cn("flex flex-wrap gap-x-3.5 gap-y-1.5", className)}>
      {shown.map((k) => {
        const Icon = amenityIcon(k);
        return (
          <li key={k} className="flex items-center gap-1.5 text-[13.5px] text-muted-foreground">
            <Icon className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
            {amenityLabel(k)}
          </li>
        );
      })}
      {more > 0 && <li className="text-[13.5px] font-semibold text-muted-foreground">+{more} more</li>}
    </ul>
  );
}

/** Tappable chips. A tick appears when picked, so the state never depends on colour alone. */
export function AmenityPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  // Keep any amenity the database already has that is not in our list, so editing never drops it.
  const extra = value.filter((k) => !AMENITIES.some((a) => a.key === k));
  const all = [...AMENITIES.map((a) => a.key as string), ...extra];
  return (
    <ul className="flex flex-wrap gap-2" aria-label="What the room has">
      {all.map((k) => {
        const on = value.includes(k);
        const Icon = amenityIcon(k);
        return (
          <li key={k}>
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(k)}
              className={cn(
                "flex min-h-11 cursor-pointer touch-manipulation items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] [-webkit-tap-highlight-color:transparent]",
                on
                  ? "border-[var(--shell)] bg-[var(--shell)] text-white"
                  : "border-border bg-card text-foreground hover:border-foreground/30 hover:bg-hover",
              )}
            >
              {on ? <Check className="size-4" strokeWidth={2.4} aria-hidden /> : <Icon className="size-4" strokeWidth={1.9} aria-hidden />}
              {amenityLabel(k)}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
