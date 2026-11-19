import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Snowflake,
  Droplets,
  Zap,
  Armchair,
  BrushCleaning,
  Wrench,
  AlertTriangle,
  Check,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel } from "@/components/dashboard/Dashboard";
import { RoomOpening, OPENING, type OpeningState } from "@/components/shared/RoomOpening";
import { toast } from "sonner";
import { getStaff } from "@/lib/auth";
import {
  categories,
  visibleUnits,
  validateIssue,
  type Priority,
  type UnitStatus,
} from "@/lib/operations";
import { useQueryClient } from "@tanstack/react-query";
import { useOperations, operationsKey } from "./use-operations";
import { PhotoPicker, type PickedPhoto } from "@/components/operations/PhotoPicker";
import { enqueue, flushQueue, getQueue, loadQueue, newSeq, queueUsable } from "@/lib/offline/queue";
import { sendEntry } from "@/lib/offline/send";
import { WAITING_WORDS, type ReportEntry } from "@/lib/offline/queue-logic";
import { BIG_BUTTON, TAP } from "./phone-parts";
import { cn } from "@/lib/utils";

/** Plain words and a pastel tone for each kind of fault. Order matches `categories`. */
const KINDS: { icon: LucideIcon; word: string; tile: string; ink: string }[] = [
  { icon: Snowflake, word: "Air conditioner", tile: "bg-[#e7ecfc]", ink: "text-[var(--guest)]" },
  { icon: Droplets, word: "Water or toilet", tile: "bg-[#e3f4ec]", ink: "text-[var(--verd)]" },
  { icon: Zap, word: "Light or power", tile: "bg-[#fbf0dc]", ink: "text-[var(--ochre-ink)]" },
  { icon: Armchair, word: "Bed or furniture", tile: "bg-[#efe9fa]", ink: "text-[var(--sand)]" },
  { icon: BrushCleaning, word: "Not clean", tile: "bg-[#e7ecfc]", ink: "text-[var(--guest)]" },
  { icon: Wrench, word: "Something else", tile: "bg-[#fbe6e6]", ink: "text-[var(--danger)]" },
];

const HOW_BAD: { priority: Priority; word: string; line: string }[] = [
  { priority: "Normal", word: "Can wait", line: "Fix it when you can" },
  { priority: "High", word: "Fix today", line: "A guest will notice" },
  { priority: "Critical", word: "Danger", line: "Tell the manager too" },
];

const stateOf = (s: UnitStatus): OpeningState =>
  s === "Ready"
    ? "ready"
    : s === "Dirty"
      ? "dirty"
      : s === "Cleaning"
        ? "cleaning"
        : s === "Cleaned"
          ? "inspect"
          : s === "Maintenance" || s === "Out of Service"
            ? "blocked"
            : "guest";

const press =
  "transition-[transform,box-shadow,background-color] duration-150 ease-out active:scale-[0.97] " + TAP;

export function ReportIssuePage({ initialUnit }: { initialUnit?: string | undefined }) {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [unitId, setUnit] = useState(initialUnit ?? "");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState<Priority>("Normal");
  const [blocking, setBlocking] = useState(false);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [saving, setSaving] = useState(false);

  const allowed = data ? visibleUnits(data, staff.role, staff.name) : [];
  const unit = allowed.find((u) => u.id === unitId);
  // The note is optional on screen. The saved description always says what and where, so it is never empty.
  const trimmed = note.trim();
  const description = unit && category ? (trimmed ? `${category}: ${trimmed}` : `${category} fault in ${unit.name}`) : "";
  const input = {
    unitId: unit?.id ?? "",
    category,
    priority,
    blocking,
    description,
    photos: [], // photos travel separately (issue_photos), see send()
  };
  const valid = Boolean(validateIssue(input));
  const missing = !unit ? "Pick a room first." : !category ? "Now pick what is wrong." : null;

  const goOn = (issueId: string | undefined) => {
    if (!data || !unit) return;
    if (staff.role === "Housekeeping") {
      const task = data.tasks.find((t) => t.unitId === unit.id && t.assignee === staff.name);
      if (task) navigate({ to: "/housekeeping/tasks/$id", params: { id: task.id } });
      else navigate({ to: "/housekeeping/my-tasks" });
    } else if (issueId) navigate({ to: "/maintenance/$id", params: { id: issueId } });
    else navigate({ to: "/maintenance" });
  };

  /**
   * The report goes into the phone's waiting list first (with its photos), then is sent: at once
   * when there is signal, otherwise by itself when the signal comes back. The server makes one
   * issue per report however many times it is sent.
   */
  const send = async () => {
    if (!data || !unit || !valid || saving) return;
    setSaving(true);
    const now = Date.now();
    await loadQueue();
    const entry: ReportEntry = {
      kind: "report",
      id: crypto.randomUUID(),
      seq: newSeq(now),
      staffId: staff.id,
      createdAt: now,
      attempts: 0,
      nextAt: now,
      label: `${unit.name}: fault reported${photos.length ? ` with ${photos.length} ${photos.length === 1 ? "photo" : "photos"}` : ""}`,
      unitId: unit.id,
      input: { category, priority: priority.toLowerCase(), blocking, description },
      photos: photos.map((p) => ({ id: p.id, blob: p.blob })),
    };
    try {
      let queued = false;
      if (queueUsable()) {
        try {
          await enqueue([entry]);
          queued = true;
        } catch {
          // storage full or blocked: send straight away below
        }
      }
      if (queued) {
        // give a good signal a moment to send it before moving on
        if (navigator.onLine) await Promise.race([flushQueue(), new Promise((r) => setTimeout(r, 10_000))]);
        const waiting = getQueue().find((e) => e.id === entry.id);
        if (waiting) toast.success(`Saved on this phone · ${unit.name}`, { description: WAITING_WORDS, duration: 6000 });
        goOn(waiting?.kind === "report" ? waiting.issueId : entry.issueId);
        return;
      }
      const outcome = await sendEntry(entry, async () => {});
      if (outcome.type === "retry") {
        toast.error("No signal. The fault was not sent.", {
          description: "This phone cannot keep it. Try again where there is signal.",
        });
        return;
      }
      if (outcome.type !== "done") {
        toast.error("Could not send.", { description: outcome.message });
        return;
      }
      await client.invalidateQueries({ queryKey: operationsKey });
      toast.success(`Sent to maintenance · ${unit.name}`);
      if (outcome.skipped?.length) toast.error("A photo was not kept.", { description: outcome.skipped[0] });
      goOn(outcome.issueId);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[640px] md:max-w-3xl">
      <header className="mb-5">
        <h1 className="font-display text-[28px] leading-tight font-extrabold">Report a fault</h1>
        <p className="mt-1 text-[15px] text-muted-foreground">
          Tell maintenance what is broken. It takes three taps.
        </p>
      </header>

      {q.isError ? (
        <ErrorAlert
          message="Rooms could not be loaded. Check the signal and try again."
          onRetry={() => q.refetch()}
        />
      ) : q.isPending ? (
        <div role="status" aria-label="Loading rooms" className="space-y-4">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-60 rounded-2xl" />
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Panel title="Which room?">
            {allowed.length === 0 ? (
              <p className="text-[15px] text-muted-foreground">
                You have no rooms to report on right now.
              </p>
            ) : (
              <div
                role="radiogroup"
                aria-label="Room"
                className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5"
              >
                {allowed.map((u) => {
                  const on = u.id === unitId;
                  const st = stateOf(u.status);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setUnit(u.id)}
                      className={cn(
                        "relative flex min-h-[104px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-card p-2 text-center ring-1 ring-border",
                        press,
                        on && "bg-[#131a2c] text-white ring-2 ring-[#131a2c]",
                      )}
                    >
                      <RoomOpening state={st} size={40} />
                      <span className="text-[17px] leading-none font-extrabold">
                        {u.name.replace(/^Room /, "")}
                      </span>
                      <span className={cn("text-[12px]", on ? "text-white/80" : "text-muted-foreground")}>
                        {OPENING[st].word}
                      </span>
                      {on && (
                        <Check
                          className="absolute top-1.5 right-1.5 size-4 text-[var(--ochre)]"
                          strokeWidth={3}
                          aria-hidden
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {unit?.guest && (
              <div className="mt-3 flex gap-2 rounded-2xl bg-[var(--ochre-tint)] p-3 text-[14px] font-medium text-[var(--ochre-ink)]">
                <AlertTriangle className="size-5 shrink-0" aria-hidden />A guest is in this room (
                {unit.guest}). Knock before you go in.
              </div>
            )}
          </Panel>

          <Panel title="What is wrong?">
            <div
              role="radiogroup"
              aria-label="What is wrong"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
            >
              {categories.map((c, i) => {
                const k = KINDS[i] ?? KINDS[5]!;
                const on = category === c;
                const Icon = k.icon;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setCategory(c)}
                    className={cn(
                      "relative flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-2xl p-3 text-center text-[16px] leading-tight font-bold",
                      k.tile,
                      press,
                      on && "ring-[3px] ring-[#131a2c]",
                    )}
                  >
                    <Icon className={cn("size-9", k.ink)} strokeWidth={1.8} aria-hidden />
                    {k.word}
                    {on && (
                      <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-[#131a2c] text-white">
                        <Check className="size-3.5" strokeWidth={3.5} aria-hidden />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="How bad is it?">
            <div role="radiogroup" aria-label="How bad is it" className="grid grid-cols-3 gap-2.5">
              {HOW_BAD.map((h) => {
                const on = priority === h.priority;
                return (
                  <button
                    key={h.priority}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPriority(h.priority)}
                    className={cn(
                      "flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl bg-card p-2 text-center ring-1 ring-border",
                      press,
                      on &&
                        (h.priority === "Critical"
                          ? "bg-[var(--danger)] text-white ring-2 ring-[var(--danger)]"
                          : "bg-[#131a2c] text-white ring-2 ring-[#131a2c]"),
                    )}
                  >
                    <span className="text-[16px] leading-tight font-extrabold">{h.word}</span>
                    <span className={cn("text-[12px] leading-tight", on ? "text-white/80" : "text-muted-foreground")}>
                      {h.line}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={blocking}
              onClick={() => setBlocking((b) => !b)}
              className={cn(
                "mt-3 flex min-h-[64px] w-full items-center gap-3 rounded-2xl bg-card p-3 text-left ring-1 ring-border",
                press,
                blocking && "bg-[#fbe6e6] ring-2 ring-[var(--danger)]",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full border-2",
                  blocking ? "border-[var(--danger)] bg-[var(--danger)] text-white" : "border-foreground/25",
                )}
              >
                {blocking && <Check className="size-4" strokeWidth={3.5} />}
              </span>
              <span>
                <span className="block text-[16px] font-bold">Do not sell this room</span>
                <span className="block text-[13px] text-muted-foreground">
                  Nobody can book it until it is fixed.
                </span>
              </span>
            </button>
          </Panel>

          <Panel title="Anything to add?">
            <Textarea
              aria-label="Note for maintenance (optional)"
              maxLength={450}
              className="min-h-[96px] text-[16px]"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional. For example: the cold air does not come out."
            />
            <div className="mt-4">
              <p className="mb-2 text-[14px] font-semibold text-muted-foreground">Photos (optional, up to 3)</p>
              <PhotoPicker photos={photos} onChange={setPhotos} />
            </div>
          </Panel>

          <div className="sticky bottom-[calc(56px+env(safe-area-inset-bottom))] z-20 -mx-4 border-t border-border bg-background px-4 pt-3 pb-3 md:bottom-4 md:mx-0 md:rounded-2xl md:border">
            {missing && <p className="mb-2 text-center text-[14px] text-muted-foreground">{missing}</p>}
            <Button type="submit" className={BIG_BUTTON} disabled={!valid || saving}>
              {saving ? "Sending…" : "Send to maintenance"}
            </Button>
            <Button asChild variant="ghost" className={cn("mt-1 h-11 w-full", TAP)}>
              <Link to={staff.role === "Housekeeping" ? "/housekeeping/my-tasks" : "/maintenance"}>
                Cancel
              </Link>
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
