import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Archive, ArchiveRestore, BedDouble, Check, Minus, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { useShake } from "@/components/motion/useShake";
import { cn } from "@/lib/utils";
import { AmenityPicker } from "./amenities";
import {
  LIMITS, SUGGESTED_TYPES, hasErrors, isDirty, parseRate, rateReadback, validateDraft,
  type DraftErrors, type RoomDraft,
} from "./room-form";

const field = "h-12 text-[16px] md:text-[16px]";
const label = "text-[14px] font-bold";

export function FieldError({ children }: { children: ReactNode }) {
  return (
    <span role="alert" className="flex items-center gap-1.5 text-[13.5px] font-semibold text-danger">
      <AlertTriangle className="size-4 shrink-0" aria-hidden /> {children}
    </span>
  );
}

function Card({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border sm:p-6">
      <h2 className="font-display text-[17px] font-bold tracking-[-0.01em]">{title}</h2>
      {help && <p className="mt-0.5 text-[14px] text-muted-foreground">{help}</p>}
      <div className="mt-4 grid gap-4">{children}</div>
    </section>
  );
}

function Stepper({
  value, onChange, min, max, unit, ariaLabel,
}: { value: number; onChange: (n: number) => void; min: number; max: number; unit: string; ariaLabel: string }) {
  const btn =
    "grid size-12 cursor-pointer touch-manipulation place-items-center rounded-lg border border-input bg-card shadow-sm transition-[background-color,transform] duration-150 ease-out hover:bg-hover active:scale-[0.95] disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="flex items-center gap-3" role="group" aria-label={ariaLabel}>
      <button type="button" className={btn} aria-label={`One less ${unit}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Minus className="size-5" aria-hidden />
      </button>
      <span className="num min-w-14 text-center text-[24px] font-bold" aria-live="polite">{value}</span>
      <button type="button" className={btn} aria-label={`One more ${unit}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus className="size-5" aria-hidden />
      </button>
    </div>
  );
}

export interface RoomFormViewProps {
  mode: "add" | "edit";
  initial: RoomDraft;
  /** The saved rate when editing, so a change can be read back. */
  originalRate: number | null;
  others: { id: string; name: string }[];
  editingId?: string | undefined;
  /** Room types already in use. */
  types: string[];
  saving: boolean;
  /** A problem from the server, shown at the top (for example "not switched on yet"). */
  serverError?: string | undefined;
  onSave: (draft: RoomDraft) => void;
  onCancel: () => void;
  onDirtyChange?: ((dirty: boolean) => void) | undefined;
  /** Edit only: take the room out of use, or bring it back. */
  retire?: { active: boolean; reason: string; busy: boolean; onRetire: (reason: string) => void; onRestore: () => void } | undefined;
}

export function RoomFormView(p: RoomFormViewProps) {
  const [d, setD] = useState<RoomDraft>(p.initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [readback, setReadback] = useState<string | null>(null);
  const [formRef, shake] = useShake<HTMLDivElement>();
  const set = <K extends keyof RoomDraft>(k: K, v: RoomDraft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    if (errors[k as keyof DraftErrors]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const dirty = useMemo(() => isDirty(d, p.initial), [d, p.initial]);
  const { onDirtyChange } = p;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const typeChoices = useMemo(() => {
    const used = p.types;
    return [...used, ...SUGGESTED_TYPES.filter((t) => !used.some((u) => u.toLowerCase() === t.toLowerCase()))];
  }, [p.types]);

  const submit = () => {
    const e = validateDraft(d, p.others, p.editingId);
    setErrors(e);
    if (hasErrors(e)) {
      shake();
      return;
    }
    const line = p.mode === "edit" ? rateReadback(d.name, p.originalRate, parseRate(d.rate)) : null;
    if (line) {
      setReadback(line);
      return;
    }
    p.onSave(d);
  };

  return (
    <div ref={formRef} className="grid max-w-3xl gap-5 pb-4">
      {p.serverError && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
          <AlertTriangle className="mt-0.5 size-4.5 shrink-0" aria-hidden />
          {p.serverError}
        </p>
      )}
      <form
        noValidate
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Card title="The room">
          <label className="grid gap-1.5">
            <span className={label}>Room name</span>
            <Input className={field} value={d.name} placeholder="Room 103" aria-invalid={Boolean(errors.name)} onChange={(e) => set("name", e.target.value)} />
            {errors.name && <FieldError>{errors.name}</FieldError>}
          </label>

          <div className="grid gap-1.5">
            <label htmlFor="room-type" className={label}>Kind of room</label>
            <Input id="room-type" className={field} value={d.type} placeholder="Deluxe Room" aria-invalid={Boolean(errors.type)} onChange={(e) => set("type", e.target.value)} />
            <ul className="flex flex-wrap gap-2" aria-label="Kinds of room to pick from">
              {typeChoices.map((t) => {
                const on = d.type.trim().toLowerCase() === t.toLowerCase();
                return (
                  <li key={t}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => set("type", t)}
                      className={cn(
                        "flex min-h-11 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]",
                        on ? "border-[var(--shell)] bg-[var(--shell)] text-white" : "border-border bg-card hover:bg-hover",
                      )}
                    >
                      {on && <Check className="size-4" strokeWidth={2.4} aria-hidden />}
                      {t}
                    </button>
                  </li>
                );
              })}
            </ul>
            {errors.type && <FieldError>{errors.type}</FieldError>}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <span className={label}>
                <Users className="mr-1.5 inline size-4 align-[-2px]" aria-hidden />
                Sleeps
              </span>
              <Stepper value={d.capacity} min={1} max={20} unit="guest" ariaLabel="How many guests it sleeps" onChange={(n) => set("capacity", n)} />
              {errors.capacity && <FieldError>{errors.capacity}</FieldError>}
            </div>
            <div className="grid gap-1.5">
              <span className={label}>Floor</span>
              <Stepper value={d.floor} min={-5} max={100} unit="floor" ariaLabel="Which floor" onChange={(n) => set("floor", n)} />
              {errors.floor && <FieldError>{errors.floor}</FieldError>}
            </div>
          </div>

          <label className="grid gap-1.5">
            <span className={label}>
              <BedDouble className="mr-1.5 inline size-4 align-[-2px]" aria-hidden />
              Beds
            </span>
            <Input className={field} value={d.beds} placeholder="1 double bed" aria-invalid={Boolean(errors.beds)} onChange={(e) => set("beds", e.target.value)} />
            {errors.beds && <FieldError>{errors.beds}</FieldError>}
          </label>
        </Card>

        <Card title="Price" help="What one night costs. The night audit charges this each night.">
          <label className="grid gap-1.5">
            <span className={label}>Nightly rate</span>
            <span className="relative block">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[20px] font-bold text-muted-foreground" aria-hidden>
                GH₵
              </span>
              <Input
                inputMode="decimal"
                className="num h-16 pl-[4.25rem] text-[30px] font-bold md:text-[30px]"
                value={d.rate}
                placeholder="450"
                aria-label="Nightly rate in cedis"
                aria-invalid={Boolean(errors.rate)}
                onChange={(e) => set("rate", e.target.value)}
              />
            </span>
            {errors.rate && <FieldError>{errors.rate}</FieldError>}
          </label>
          {p.mode === "edit" && (
            <p className="text-[13.5px] text-muted-foreground">
              Changing the rate never changes charges that are already posted. Only nights not yet audited use the new rate.
            </p>
          )}
        </Card>

        <Card title="What a guest gets" help="Words a guest would use. Tap everything this room has.">
          <label className="grid gap-1.5">
            <span className={label}>Description</span>
            <Textarea
              className="min-h-32 text-[16px] md:text-[16px]"
              value={d.description}
              placeholder="A bright room on the second floor with a double bed, air conditioning and its own bathroom."
              aria-invalid={Boolean(errors.description)}
              onChange={(e) => set("description", e.target.value)}
            />
            <span className="flex justify-between gap-3 text-[13px] text-muted-foreground">
              <span>What a guest gets in this room.</span>
              <span className="num">
                {d.description.length} / {LIMITS.description}
              </span>
            </span>
            {errors.description && <FieldError>{errors.description}</FieldError>}
          </label>
          <div className="grid gap-2">
            <span className={label}>Amenities</span>
            <AmenityPicker value={d.amenities} onChange={(a) => set("amenities", a)} />
          </div>
        </Card>
      </form>

      {p.mode === "edit" && p.retire && <RetireCard retire={p.retire} />}

      <div className="sticky bottom-3 z-30 rounded-2xl bg-card/95 p-3 shadow-md ring-1 ring-border backdrop-blur-sm">
        <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
          <Button type="button" size="lg" variant="outline" onClick={p.onCancel} disabled={p.saving}>
            Cancel
          </Button>
          <Button type="button" size="lg" disabled={p.saving || (p.mode === "edit" && !dirty)} onClick={submit}>
            <TextSwap>{p.saving ? "Saving…" : p.mode === "add" ? "Save room" : "Save changes"}</TextSwap>
          </Button>
        </div>
      </div>

      <AlertDialog open={readback != null} onOpenChange={(o) => !o && setReadback(null)}>
        <AlertDialogContent className="max-w-[calc(100%-32px)] rounded-xl sm:max-w-md">
          <AlertDialogTitle className="font-display text-[20px] font-bold">Check the new rate</AlertDialogTitle>
          <AlertDialogDescription className="num text-[17px] font-semibold text-foreground">{readback}</AlertDialogDescription>
          <p className="text-[14px] text-muted-foreground">Nights already charged stay as they are.</p>
          <div className="grid grid-cols-[1fr_1.4fr] gap-2.5 pt-2">
            <Button variant="outline" size="lg" onClick={() => setReadback(null)}>
              Go back
            </Button>
            <Button
              size="lg"
              onClick={() => {
                setReadback(null);
                p.onSave(d);
              }}
            >
              Save
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RetireCard({ retire }: { retire: NonNullable<RoomFormViewProps["retire"]> }) {
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const bad = reason.trim().length < 3;
  if (!retire.active) {
    return (
      <Card title="This room is not in use" help={retire.reason ? `Why: ${retire.reason}` : "It is hidden from booking and walk-ins."}>
        <Button type="button" size="lg" variant="outline" disabled={retire.busy} onClick={retire.onRestore}>
          <ArchiveRestore aria-hidden /> Bring this room back
        </Button>
      </Card>
    );
  }
  return (
    <Card title="Take this room out of use" help="For a room that is closed for good or for a long time. Its history is kept. It cannot be booked until you bring it back.">
      {open ? (
        <div className="grid gap-3">
          <label className="grid gap-1.5">
            <span className={label}>Why is it going out of use?</span>
            <Input className={field} value={reason} placeholder="Closed for renovation" onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="grid grid-cols-[1fr_1.4fr] gap-2.5">
            <Button type="button" variant="outline" size="lg" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" size="lg" disabled={bad || retire.busy} onClick={() => retire.onRetire(reason)}>
              <Archive aria-hidden /> Take out of use
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" size="lg" variant="outline" onClick={() => setOpen(true)}>
          <Archive aria-hidden /> Take this room out of use
        </Button>
      )}
    </Card>
  );
}
