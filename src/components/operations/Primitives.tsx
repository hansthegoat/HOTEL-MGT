import { useState, type ReactNode } from "react";
import { useSlidingPill } from "@/components/motion/useSlidingPill";
import { Check, Clock, Sun, Plus, MoreHorizontal, Search } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { formatDistanceToNow, format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/shared/Skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { cn } from "@/lib/utils";
import {
  checklistLabels,
  canReturn,
  type Role,
  type Priority,
  type UnitStatus,
  type Photo,
} from "@/lib/operations";
import { PhotoUploader } from "./PhotoUploader";
export const tones: Record<string, string> = {
  Ready: "bg-[#e3f4ec] text-[var(--verd)] border-transparent",
  Occupied: "bg-[#e7ecfc] text-[var(--guest)] border-transparent",
  Dirty: "bg-[#fbf0dc] text-[var(--ochre-ink)] border-transparent",
  Cleaning: "bg-[#fbf0dc] text-[var(--ochre-ink)] border-transparent",
  Cleaned: "bg-[#e7ecfc] text-[var(--guest)] border-transparent",
  Maintenance: "bg-[#fbe6e6] text-[var(--danger)] border-transparent",
  "Out of Service": "bg-[#fbe6e6] text-[var(--danger)] border-transparent",
  "House Use": "bg-hover text-muted-foreground border-transparent",
  "Day Use": "bg-[#e7ecfc] text-[var(--guest)] border-transparent",
  Low: "bg-hover text-muted-foreground border-transparent",
  Normal: "bg-hover text-foreground border-transparent",
  High: "bg-[#fbf0dc] text-[var(--ochre-ink)] border-transparent",
  Critical: "bg-[#fbe6e6] text-[var(--danger)] border-transparent",
  Unassigned: "bg-[#fbf0dc] text-[var(--ochre-ink)] border-transparent",
  Assigned: "bg-[#e7ecfc] text-[var(--guest)] border-transparent",
  "In Progress": "bg-[#fbf0dc] text-[var(--ochre-ink)] border-transparent",
  New: "bg-[#fbe6e6] text-[var(--danger)] border-transparent",
  Blocked: "bg-[#fbe6e6] text-[var(--danger)] border-transparent",
  Resolved: "bg-[#e3f4ec] text-[var(--verd)] border-transparent",
  Cancelled: "bg-hover text-muted-foreground border-transparent",
};
export function OperationalPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[13px] font-bold tabular-nums",
        tones[status] ?? "border-transparent bg-hover text-muted-foreground",
      )}
    >
      {status === "Cleaning" && (
        <span className="size-1.5 rounded-full bg-warning motion-safe:animate-pulse" />
      )}
      {status === "Day Use" && <Sun className="size-3.5" aria-hidden />}
      {status}
    </span>
  );
}
export function UnitStatusPill({ status }: { status: UnitStatus }) {
  return <OperationalPill status={status} />;
}
export function PriorityPill({ priority }: { priority: Priority }) {
  return <OperationalPill status={priority} />;
}
export function RelativeTime({ at }: { at: string }) {
  return (
    <time dateTime={at} className="num text-xs text-muted-foreground">
      {formatDistanceToNow(new Date(at), { addSuffix: true })}
    </time>
  );
}
export function Timer({ started, now }: { started?: string | undefined; now: number }) {
  const seconds = started ? Math.max(0, Math.floor((now - new Date(started).getTime()) / 1000)) : 0;
  return (
    <span className="num inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Clock className="size-3" />
      {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}
export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="mb-5 min-w-0 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-display text-[17px] font-bold tracking-[-0.01em]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Segments({
  values,
  value,
  onChange,
  label = "View",
}: {
  values: readonly string[];
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const { ref, pillRef } = useSlidingPill(value);
  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      className="relative flex shrink-0 gap-0.5 rounded-xl bg-hover p-[3px]"
    >
      <span ref={pillRef} aria-hidden className="t-tabs-pill rounded-[9px] bg-card shadow-sm ring-1 ring-border/70" />
      {values.map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={v === value}
          onClick={() => onChange(v)}
          className={cn(
            "relative z-[1] min-h-10 cursor-pointer rounded-[9px] px-3.5 text-[14px] font-semibold transition-colors duration-150",
            value === v ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-[13px] font-medium">
      {label}
      {children}
    </label>
  );
}
export function OpsMenu({
  items,
}: {
  items: { label: string; action: () => void; disabled?: boolean }[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label="More actions">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((i) => (
          <DropdownMenuItem key={i.label} disabled={Boolean(i.disabled)} onSelect={i.action}>
            {i.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
export function Progress({ checks }: { checks: boolean[] }) {
  const done = checks.filter(Boolean).length;
  return (
    <div className="mb-3">
      <div className="mb-2 flex justify-between text-xs text-muted-foreground">
        <span>Checklist</span>
        <span className="num">
          {done} of {checks.length}
        </span>
      </div>
      <div className="flex h-0.5 gap-px bg-hover">
        {checks.map((check, i) => (
          <span key={i} className={cn("flex-1", check && "bg-accent")} />
        ))}
      </div>
    </div>
  );
}
export function Checklist({
  checks,
  onChange,
  full = false,
  itemNotes,
  onNote,
  itemPhotos,
  onPhotos,
  disabled = false,
}: {
  checks: boolean[];
  onChange: (checks: boolean[]) => void;
  full?: boolean;
  itemNotes?: string[];
  onNote?: (index: number, text: string) => void;
  itemPhotos?: Photo[][];
  onPhotos?: (index: number, photos: Photo[]) => void;
  disabled?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <div>
      <Progress checks={checks} />
      {checklistLabels.map((label, i) => (
        <div key={label} className="border-b border-border/60 last:border-0">
          <Button
            disabled={disabled}
            variant="ghost"
            role="checkbox"
            aria-checked={checks[i]}
            aria-label={label}
            onClick={() => onChange(checks.map((c, j) => (j === i ? !c : c)))}
            className={cn(
              "h-auto min-h-11 w-full justify-start whitespace-normal px-1 py-2 text-left text-[13px] font-normal",
              checks[i] && "bg-accent/[0.04]",
            )}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border",
                checks[i] ? "border-accent bg-accent text-accent-foreground" : "border-border",
              )}
            >
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
                <motion.path
                  d="M5 12l4 4L19 6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  initial={false}
                  animate={{ pathLength: checks[i] ? 1 : 0 }}
                  transition={{ duration: reduced ? 0 : 0.2 }}
                />
              </svg>
            </span>
            <span className={cn(checks[i] && "text-muted-foreground line-through")}>{label}</span>
          </Button>
          {full && (
            <div className="mb-3 ml-9 space-y-2">
              <Input
                disabled={disabled}
                aria-label={`Note for ${label}`}
                placeholder="Item note (optional)"
                defaultValue={itemNotes?.[i]}
                onBlur={(e) => onNote?.(i, e.target.value)}
              />
              {onPhotos && (
                <PhotoUploader
                  photos={itemPhotos?.[i] ?? []}
                  onChange={(p) => onPhotos(i, p)}
                  compact
                  comingSoon
                />
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  onConfirm,
  unblock = false,
  role = "Manager",
  requireReason = false,
  confirmationPhrase,
  freeReason = false,
  children,
}: {
  /** Extra content shown above the reason (e.g. the repair photo for the approver). */
  children?: ReactNode;
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  onConfirm: (reason: string) => void;
  unblock?: boolean;
  role?: Role;
  requireReason?: boolean;
  confirmationPhrase?: string | undefined;
  freeReason?: boolean;
}) {
  const [text, setText] = useState("");
  const [reason, setReason] = useState("");
  const valid = unblock
    ? canReturn(role, text, reason)
    : (!requireReason || reason.trim().length >= (freeReason ? 10 : 1)) && (!confirmationPhrase || text === confirmationPhrase);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          setText("");
          setReason("");
        }
      }}
    >
      <AlertDialogContent className="max-w-[calc(100%-32px)] rounded-xl sm:max-w-lg">
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>
          {description ?? "This change affects unit operations. Please confirm before continuing."}
        </AlertDialogDescription>
        {children}
        {(requireReason || unblock) && (
          <Field label="Reason">
            {freeReason ? <Textarea aria-label="Reason" value={reason} onChange={e=>setReason(e.target.value)} /> :
            <select
              aria-label="Reason"
              className="h-11 rounded-md border border-border bg-card px-3"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              <option value="">Select a reason</option>
              {(unblock
                ? ["Repair verified", "Manager approved", "Inspection completed"]
                : ["Maintenance", "Deep clean", "Safety concern", "Owner stay", "Other"]
              ).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>}
          </Field>
        )}
        {(unblock || confirmationPhrase) && (
          <Field label={`Type “${confirmationPhrase ?? 'return to service'}” to confirm`}>
            <Input
              aria-label="Confirmation phrase"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              onClose();
              setText("");
              setReason("");
            }}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!valid}
            onClick={() => {
              onConfirm(reason);
              onClose();
              setText("");
              setReason("");
            }}
          >
            Confirm
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
export const staffNames = ["Abena Frimpong", "Kofi Asante", "Ama Owusu"];
export function AssignDialog({
  open,
  onClose,
  onAssign,
  bulk = false,
}: {
  open: boolean;
  onClose: () => void;
  onAssign: (name: string) => void;
  bulk?: boolean;
}) {
  const [search, setSearch] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[calc(100%-32px)] rounded-xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{bulk ? "Assign selected tasks" : "Reassign"}</DialogTitle>
          <DialogDescription>Select a staff member.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            aria-label="Search assignees"
            className="h-11 pl-9"
            placeholder="Search staff"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <p className="label-caps">Recent assignees</p>
        {staffNames
          .filter((n) => n.toLowerCase().includes(search.toLowerCase()))
          .map((n) => (
            <Button
              className="min-h-11 justify-start"
              variant="ghost"
              key={n}
              onClick={() => {
                onAssign(n);
                onClose();
              }}
            >
              {n}
            </Button>
          ))}
        {!staffNames.some((n) => n.toLowerCase().includes(search.toLowerCase())) && (
          <p className="py-6 text-center text-muted-foreground">No staff found</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
export function DataTable({ headers, children }: { headers: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-card shadow-sm ring-1 ring-border">
      <table className="w-full whitespace-nowrap text-left text-[14px] tabular-nums">
        <thead className="border-b border-border bg-hover/50">
          <tr>
            {headers.map((h, i) => (
              <th key={i} scope="col" className="h-10 px-4 text-[13px] font-semibold text-muted-foreground">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_tr]:border-b [&_tr]:border-border [&_tr:last-child]:border-0 [&_tr]:transition-colors [&_tr]:duration-150 [&_tr:hover]:bg-hover/60 [&_td]:px-4 [&_td]:py-3">
          {children}
        </tbody>
      </table>
    </div>
  );
}
export function LoadingState({
  view = "detail",
  columns = 4,
  rows = 3,
}: {
  view?: string;
  columns?: number;
  rows?: number;
}) {
  if (view === "Table" || view === "List")
    return (
      <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
        <Skeleton className="h-10 rounded-none" />
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="flex h-[67px] items-center gap-6 border-t px-4">
            {Array.from({ length: 6 }, (_, j) => (
              <Skeleton key={j} className="h-4 flex-1" />
            ))}
          </div>
        ))}
      </div>
    );
  if (view === "detail")
    return (
      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div>
          {[180, 230, 240, 170].map((h, i) => (
            <Skeleton key={i} style={{ height: h }} className="mb-6" />
          ))}
        </div>
        <div>
          {[180, 230, 170].map((h, i) => (
            <Skeleton key={i} style={{ height: h }} className="mb-6" />
          ))}
        </div>
      </div>
    );
  if (view === "phone")
    return (
      <div className="mx-auto max-w-[640px]">
        {[1, 2, 3].map((i) => (
          <div className="mb-3 rounded-xl border border-border p-5" key={i}>
            <Skeleton className="mb-3 h-6 w-40" />
            <Skeleton className="mb-5 h-5 w-32" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="mt-3 h-11 w-full" />
          </div>
        ))}
      </div>
    );
  return (
    <div
      className={cn(
        "gap-4",
        view === "Board"
          ? "flex overflow-x-auto"
          : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4",
      )}
    >
      {Array.from({ length: view === "Grid" ? 8 : columns }, (_, i) => (
        <div key={i} className={cn(view === "Board" && "w-[260px] shrink-0 flex-1")}>
          {view === "Board" && <Skeleton className="mb-4 h-6 w-28" />}
          {Array.from({ length: view === "Grid" ? 1 : rows }, (_, j) => (
            <div key={j} className="mb-3 rounded-xl border border-border p-4">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="mt-2 h-4 w-36" />
              <Skeleton className="mt-5 h-4 w-full" />
              <Skeleton className="mt-3 h-11 w-full" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
export function QueryState({
  loading,
  error,
  retry,
  view,
  children,
}: {
  loading: boolean;
  error: boolean;
  retry: () => void;
  view?: string;
  children: ReactNode;
}) {
  if (error) return <ErrorAlert message="Operations could not be loaded." onRetry={retry} />;
  if (loading) return <LoadingState view={view ?? "detail"} />;
  return children;
}
export function Saving({ saving }: { saving: boolean }) {
  return (
    <span aria-live="polite" className="min-w-16 text-xs text-muted-foreground">
      {saving ? "Saving…" : ""}
    </span>
  );
}
export function Activity({ events }: { events: { text: string; at: string }[] }) {
  return (
    <ol className="space-y-4 border-l border-border pl-4">
      {events.map((e, i) => (
        <li key={i}>
          <p className="text-[13px]">{e.text}</p>
          <p className="num mt-1 text-xs text-muted-foreground">
            {format(new Date(e.at), "d MMM, HH:mm")}
          </p>
        </li>
      ))}
    </ol>
  );
}
export function NoItems({ title }: { title: string }) {
  return <EmptyState icon={Check} title={title} />;
}
export function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="min-h-11 min-w-11"
      onClick={onClick}
      aria-label={label}
    >
      <Plus />
    </Button>
  );
}
