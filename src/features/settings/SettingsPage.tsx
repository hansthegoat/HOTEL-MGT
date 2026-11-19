import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BedDouble, Clock, Hotel, KeyRound, Lock, Mail, MapPin, Moon, Pencil, Phone, ShieldCheck, Timer, Undo2, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { getStaff } from "@/lib/auth";
import { canSeeRates, type Role } from "@/lib/operations";
import { friendlyError } from "@/lib/errors";
import { getRooms, roomsKey } from "@/lib/api/units";
import { getInnDetails, innKey, saveInnDetails, setRoomTypeRate } from "@/lib/api/settings";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { IDLE_SIGN_OUT_MINUTES } from "@/hooks/use-idle-signout";
import { REFUND_OWNER_LIMIT } from "@/features/refunds/rules";
import { REFUND_NOTICE_HOURS } from "@/features/bookings/deposit";
import { useRefreshRooms } from "@/features/rooms/use-rooms";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Panel } from "@/components/dashboard/Dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn, formatCedis } from "@/lib/utils";
import {
  INN_LIMITS, checkPrice, draftFromInn, groupRoomPrices, innChanges, isMixed, priceReadback, priceWord, validateInn,
  type InnDetails, type InnDraft, type InnErrors, type PriceGroup,
} from "./settings-logic";

const FIELD = "h-12 text-[16px]";
const LABEL = "text-[15px] font-bold";
const READBACK = "rounded-xl bg-[#fbf0dc] px-4 py-3 text-[17px] leading-snug font-bold text-[var(--ochre-ink)]";

/** Hours before a booking with an unpaid deposit is released (phase3_deposits.sql). */
const DEPOSIT_HOLD_HOURS = 24;
/** When the night audit runs by itself (phase3_schedules.sql). */
const NIGHT_AUDIT_TIME = "03:00";

export function SettingsPage() {
  const me = getStaff();
  return <SettingsView roles={me.roles} />;
}

/** Settings in three sections, one job each: the inn's details, room prices, and the money rules (read only). */
export function SettingsView({ roles }: { roles: readonly Role[] }) {
  const isOwner = roles.includes("Owner");
  const canPrice = roles.some((r) => r === "Owner" || r === "Manager");
  return (
    <PageTransition>
      <div className="grid max-w-4xl gap-5 pb-10">
        <PageHeader title="Settings" subtitle="The inn's details, room prices and the money rules." />
        <InnSection canEdit={isOwner} />
        {canSeeRates(roles) && <PricesSection canEdit={canPrice} />}
        <RulesSection />
      </div>
    </PageTransition>
  );
}

/* ---------------------------------------------------------------------------------------------- inn details */

function Detail({ icon: Icon, label, children }: { icon: typeof Hotel; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 border-t border-border py-3 first:border-t-0">
      <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-muted-foreground">{label}</div>
        <div className="text-[16px] font-semibold break-words">{children}</div>
      </div>
    </div>
  );
}

const notSet = <span className="font-normal text-muted-foreground">Not set</span>;

function InnSection({ canEdit }: { canEdit: boolean }) {
  const q = useQuery({ queryKey: innKey, queryFn: getInnDetails });
  const [editing, setEditing] = useState(false);
  const inn = q.data;
  return (
    <Panel
      title="The inn"
      icon={Hotel}
      action={
        canEdit && inn ? (
          <Button size="lg" variant="outline" onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Change details
          </Button>
        ) : null
      }
    >
      <p className="mb-2 text-[14px] text-muted-foreground">
        Receipts and emails to guests use these details.{!canEdit && " Only the owner can change them."}
      </p>
      {q.isError ? (
        <ErrorAlert message={friendlyError(q.error)} onRetry={() => q.refetch()} />
      ) : !inn ? (
        <div className="grid gap-3" aria-hidden>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <div className="content-reveal grid sm:grid-cols-2 sm:gap-x-6">
          <Detail icon={Hotel} label="Name">{inn.name || notSet}</Detail>
          <Detail icon={Hotel} label="Short description">{inn.descriptor || notSet}</Detail>
          <Detail icon={Phone} label="Phone numbers">
            {inn.phones.length ? <span className="num">{inn.phones.join(" / ")}</span> : notSet}
          </Detail>
          <Detail icon={Mail} label="Email">{inn.email || notSet}</Detail>
          <Detail icon={MapPin} label="Address">{inn.address || notSet}</Detail>
          <Detail icon={Clock} label="Check-in and check-out">
            {inn.checkIn && inn.checkOut ? (
              <span className="num">
                In from {inn.checkIn} · Out by {inn.checkOut}
              </span>
            ) : (
              notSet
            )}
          </Detail>
        </div>
      )}
      {editing && inn && <InnDialog inn={inn} onClose={() => setEditing(false)} />}
    </Panel>
  );
}

function FieldError({ children }: { children: ReactNode }) {
  return <span className="text-[14px] font-semibold text-danger">{children}</span>;
}

function InnDialog({ inn, onClose }: { inn: InnDetails; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const [d, setD] = useState<InnDraft>(() => draftFromInn(inn));
  const [errors, setErrors] = useState<InnErrors>({});
  const [checking, setChecking] = useState(false);
  const changes = innChanges(inn, d);
  const set = <K extends keyof InnDraft>(k: K, v: InnDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const save = useMutation({
    mutationFn: () => saveInnDetails(d),
    onSuccess: () => {
      toast.success("Inn details saved");
      void qc.invalidateQueries({ queryKey: innKey });
      onClose();
    },
    onError: (e) => toast.error("Nothing was saved", { description: friendlyError(e) }),
  });

  const next = () => {
    const e = validateInn(d);
    setErrors(e);
    if (Object.keys(e).length === 0) setChecking(true);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[560px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">{checking ? "Check the changes" : "The inn's details"}</DialogTitle>
          <DialogDescription>{checking ? "Guests will see these on receipts and emails." : "Change what is wrong, then check it before saving."}</DialogDescription>
        </DialogHeader>

        {checking ? (
          <div className="grid gap-4 px-6 pt-5 pb-6">
            <ul className="grid gap-2" aria-live="polite">
              {changes.map((c) => (
                <li key={c.label} className={READBACK}>
                  <span className="block text-[13px] font-semibold">{c.label}</span>
                  <span className="font-normal line-through decoration-1">{c.from}</span>
                  <span aria-hidden> → </span>
                  <span className="sr-only"> changes to </span>
                  {c.to}
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
              <Button type="button" size="lg" variant="outline" disabled={save.isPending} onClick={() => setChecking(false)}>
                Back
              </Button>
              <Button type="button" size="lg" disabled={save.isPending || !online} onClick={() => save.mutate()}>
                <TextSwap>{!online ? OFFLINE_REASON : save.isPending ? "Saving…" : "Save the details"}</TextSwap>
              </Button>
            </div>
          </div>
        ) : (
          <form
            noValidate
            className="grid gap-4 px-6 pt-5 pb-6"
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <label className="grid gap-1.5">
              <span className={LABEL}>Name of the inn</span>
              <Input className={FIELD} value={d.name} maxLength={INN_LIMITS.name} aria-invalid={Boolean(errors.name)} onChange={(e) => set("name", e.target.value)} />
              {errors.name && <FieldError>{errors.name}</FieldError>}
            </label>
            <label className="grid gap-1.5">
              <span className={LABEL}>Short description</span>
              <Input
                className={FIELD}
                value={d.descriptor}
                maxLength={INN_LIMITS.descriptor}
                placeholder="Apartment and rooms for short stay and walk-ins"
                aria-invalid={Boolean(errors.descriptor)}
                onChange={(e) => set("descriptor", e.target.value)}
              />
              {errors.descriptor && <FieldError>{errors.descriptor}</FieldError>}
            </label>
            <fieldset className="grid gap-1.5">
              <legend className={cn(LABEL, "mb-1.5")}>Phone numbers</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {d.phones.map((p, i) => (
                  <Input
                    key={i}
                    className={cn(FIELD, "num")}
                    inputMode="tel"
                    value={p}
                    placeholder={i === 0 ? "0543471797" : "Another number (optional)"}
                    aria-label={`Phone number ${i + 1}`}
                    aria-invalid={Boolean(errors.phones)}
                    onChange={(e) => set("phones", d.phones.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                ))}
              </div>
              {errors.phones && <FieldError>{errors.phones}</FieldError>}
            </fieldset>
            <label className="grid gap-1.5">
              <span className={LABEL}>Email</span>
              <Input className={FIELD} type="email" inputMode="email" value={d.email} aria-invalid={Boolean(errors.email)} onChange={(e) => set("email", e.target.value)} />
              {errors.email && <FieldError>{errors.email}</FieldError>}
            </label>
            <label className="grid gap-1.5">
              <span className={LABEL}>Address</span>
              <textarea
                className="min-h-20 w-full rounded-lg border border-input bg-card px-3 py-2 text-[16px] outline-none focus-visible:border-[var(--shell)] focus-visible:ring-[3px] focus-visible:ring-[var(--shell)]/15 aria-[invalid=true]:border-danger"
                value={d.address}
                maxLength={INN_LIMITS.address}
                aria-invalid={Boolean(errors.address)}
                onChange={(e) => set("address", e.target.value)}
              />
              {errors.address && <FieldError>{errors.address}</FieldError>}
            </label>
            <fieldset className="grid gap-1.5">
              <legend className={cn(LABEL, "mb-1.5")}>Check-in and check-out times</legend>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1">
                  <span className="text-[13px] font-semibold text-muted-foreground">Guests arrive from</span>
                  <Input className={cn(FIELD, "num")} type="time" value={d.checkIn} aria-invalid={Boolean(errors.times)} onChange={(e) => set("checkIn", e.target.value)} />
                </label>
                <label className="grid gap-1">
                  <span className="text-[13px] font-semibold text-muted-foreground">Guests leave by</span>
                  <Input className={cn(FIELD, "num")} type="time" value={d.checkOut} aria-invalid={Boolean(errors.times)} onChange={(e) => set("checkOut", e.target.value)} />
                </label>
              </div>
              {errors.times && <FieldError>{errors.times}</FieldError>}
            </fieldset>
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pt-1">
              <Button type="button" size="lg" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" size="lg" disabled={changes.length === 0}>
                {changes.length === 0 ? "Nothing changed" : "Check the changes"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------------------------------------- room prices */

function PricesSection({ canEdit }: { canEdit: boolean }) {
  const q = useQuery({ queryKey: roomsKey, queryFn: getRooms });
  const [open, setOpen] = useState<PriceGroup | null>(null);
  const groups = q.data ? groupRoomPrices(q.data) : undefined;
  return (
    <Panel title="Room prices" icon={BedDouble}>
      <p className="mb-3 text-[14px] text-muted-foreground">
        The price for one night, for each kind of room. A new price is used from tonight's night audit. Nights already
        charged do not change.{!canEdit && " Only the owner or a manager can change prices."}
      </p>
      {q.isError ? (
        <ErrorAlert message={friendlyError(q.error)} onRetry={() => q.refetch()} />
      ) : !groups ? (
        <div className="grid gap-3" aria-hidden>
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <p className="rounded-xl bg-hover px-4 py-3 text-[15px]">
          No rooms yet. <Link to="/units" className="font-semibold underline">Add rooms</Link> first.
        </p>
      ) : (
        <ul className="content-reveal divide-y divide-border overflow-hidden rounded-xl ring-1 ring-border">
          {groups.map((g) => (
            <li key={g.type} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
              <div className="min-w-0 flex-1 basis-48">
                <b className="block text-[17px] font-semibold">{g.type}</b>
                <span className="block text-[14px] text-muted-foreground">
                  {g.rooms.length === 1 ? "1 room" : `${g.rooms.length} rooms`}: {g.rooms.join(", ")}
                </span>
              </div>
              <div className="text-right">
                <span className="num block text-[19px] font-bold">{priceWord(g)}</span>
                <span className="block text-[13px] text-muted-foreground">{isMixed(g) ? "Rooms differ · a night" : "a night"}</span>
              </div>
              {canEdit && (
                <Button size="lg" variant="outline" onClick={() => setOpen(g)} aria-label={`Change the price of ${g.type}`}>
                  <Pencil aria-hidden /> Change price
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && <PriceDialog key={open.type} group={open} onClose={() => setOpen(null)} />}
    </Panel>
  );
}

function PriceDialog({ group, onClose }: { group: PriceGroup; onClose: () => void }) {
  const online = useOnline();
  const refresh = useRefreshRooms();
  const [text, setText] = useState(group.min != null && !isMixed(group) ? String(group.min) : "");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = checkPrice(text);
  const rate = "rate" in parsed ? parsed.rate : null;
  const line = priceReadback(group, rate);

  const save = useMutation({
    mutationFn: (r: number) => setRoomTypeRate(group.type, r, isMixed(group) ? null : group.min),
    onSuccess: (res) => {
      toast.success(`${group.type} now costs ${formatCedis(res.new_rate)} a night`);
      void refresh();
      onClose();
    },
    onError: (e) => {
      setChecking(false);
      setError(friendlyError(e));
      void refresh();
    },
  });

  const next = () => {
    if ("error" in parsed) return setError(parsed.error);
    if (!line) return setError("That is already the price.");
    setError(null);
    setChecking(true);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">{group.type}</DialogTitle>
          <DialogDescription>
            Now {priceWord(group)} a night · {group.rooms.join(", ")}
          </DialogDescription>
        </DialogHeader>
        {checking && line ? (
          <div className="grid gap-4 px-6 pt-5 pb-6">
            <p className={READBACK} aria-live="polite">
              {line}
            </p>
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
              <Button type="button" size="lg" variant="outline" disabled={save.isPending} onClick={() => setChecking(false)}>
                Back
              </Button>
              <Button type="button" size="lg" disabled={save.isPending || !online} onClick={() => rate != null && save.mutate(rate)}>
                <TextSwap>{!online ? OFFLINE_REASON : save.isPending ? "Saving…" : `Yes, ${formatCedis(rate ?? 0)} a night`}</TextSwap>
              </Button>
            </div>
          </div>
        ) : (
          <form
            noValidate
            className="grid gap-4 px-6 pt-5 pb-6"
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            {isMixed(group) && (
              <p className="rounded-xl bg-hover px-4 py-3 text-[14px]">
                These rooms have different prices now. Saving gives them all the same price. To price one room on its
                own, change it on the <Link to="/units" className="font-semibold underline">Rooms</Link> screen.
              </p>
            )}
            <label className="grid gap-1.5">
              <span className={LABEL}>New price for one night (GH₵)</span>
              <Input
                className={cn(FIELD, "num text-[20px] font-bold")}
                inputMode="decimal"
                autoFocus
                value={text}
                aria-invalid={Boolean(error)}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
              />
              {error && <FieldError>{error}</FieldError>}
            </label>
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
              <Button type="button" size="lg" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" size="lg">
                Check the new price
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------------------------------------- money rules */

const RULES: { icon: typeof Wallet; title: string; detail: string }[] = [
  {
    icon: Undo2,
    title: `Refunds over ${formatCedis(REFUND_OWNER_LIMIT)} need the owner`,
    detail: "Every refund needs a second person to approve it. The person who took the money cannot approve it.",
  },
  {
    icon: KeyRound,
    title: `Deposits: a booking is held ${DEPOSIT_HOLD_HOURS} hours`,
    detail: "An advance booking pays the first night by Paystack link. Not paid in time: the room is released.",
  },
  {
    icon: Wallet,
    title: `Cancel ${REFUND_NOTICE_HOURS} hours or more before arrival: deposit refunded`,
    detail: "Later than that, or a no-show: the deposit is kept.",
  },
  {
    icon: Timer,
    title: `Signed out after ${IDLE_SIGN_OUT_MINUTES} minutes with no activity`,
    detail: "So nobody can use a screen someone else left open.",
  },
  {
    icon: Moon,
    title: `Night audit runs by itself at ${NIGHT_AUDIT_TIME}`,
    detail: "It charges each guest for the night and closes the day. A manager can run it earlier.",
  },
  {
    icon: ShieldCheck,
    title: "No cash",
    detail: "Guests pay by mobile money or card through Paystack. Companies can pay by bank transfer.",
  },
];

function RulesSection() {
  return (
    <Panel title="Money rules" icon={Lock}>
      <p className="mb-3 text-[14px] text-muted-foreground">These rules are built into the system. They cannot be changed here.</p>
      <ul className="grid gap-2.5">
        {RULES.map((r) => (
          <li key={r.title} className="flex gap-3 rounded-xl bg-hover px-4 py-3">
            <r.icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
            <div>
              <b className="block text-[15.5px]">{r.title}</b>
              <span className="block text-[14px] text-muted-foreground">{r.detail}</span>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
