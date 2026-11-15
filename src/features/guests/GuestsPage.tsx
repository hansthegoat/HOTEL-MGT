import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Users, Plus, Save, ArrowUpRight } from "lucide-react";
import { useGuests, useHospitalityAction } from "./use-hospitality";
import { guestStats, guestTags, portalToken, type Guest } from "@/lib/hospitality";
import { api, units } from "@/lib/mock-data";
import { getStaff } from "@/lib/auth";
import { formatCurrency, formatDate } from "@/lib/utils";
import { SendMessageDialog } from "@/features/communications/SendMessageDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Section,
  DataTable,
  LoadingState,
  Field,
  OperationalPill,
  ConfirmDialog,
} from "@/components/operations/Primitives";
export function GuestsPage() {
  const q = useGuests(),
    [search, setSearch] = useState(""),
    [tag, setTag] = useState("All");
  const rows =
    q.data?.guests.filter(
      (g) =>
        `${g.name} ${g.email} ${g.phone}`.toLowerCase().includes(search.toLowerCase()) &&
        (tag === "All" || g.tags.includes(tag)),
    ) ?? [];
  return (
    <>
      <PageHeader title="Guests" subtitle="Guest relationships and stay history" />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <Input
          className="sm:max-w-md"
          aria-label="Search guests"
          placeholder="Search name, phone or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Guest tag"
          className="h-11 rounded-md border bg-card px-3"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
        >
          {["All", ...guestTags].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      {q.isPending ? (
        <LoadingState view="Table" />
      ) : q.isError ? (
        <ErrorAlert message={q.error.message} onRetry={() => q.refetch()} />
      ) : !rows.length ? (
        <EmptyState
          icon={Users}
          title="No matching guests"
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearch("");
                setTag("All");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <DataTable
          headers={["Guest", "Contact", "Tags", "Total stays", "Total spend", "Last stay", ""]}
        >
          {rows.map((g) => {
            const stats = guestStats(q.data?.reservations.filter((r) => r.email === g.email) ?? []);
            return (
              <tr key={g.id}>
                <td>
                  <Link
                    className="font-medium hover:underline"
                    to="/guests/$id"
                    params={{ id: g.id }}
                  >
                    {g.name}
                  </Link>
                </td>
                <td>
                  <p>{g.phone}</p>
                  <p className="text-xs text-muted-foreground">{g.email}</p>
                </td>
                <td>
                  <div className="flex gap-1">
                    {g.tags.map((t) => (
                      <OperationalPill key={t} status={t} />
                    ))}
                  </div>
                </td>
                <td className="num">{stats.stays}</td>
                <td className="num">{formatCurrency(stats.spend)}</td>
                <td className="num">{stats.last ? formatDate(stats.last) : "—"}</td>
                <td>
                  <Button variant="ghost" size="icon" aria-label={`View ${g.name}`} asChild>
                    <Link to="/guests/$id" params={{ id: g.id }}>
                      <ArrowUpRight />
                    </Link>
                  </Button>
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}
    </>
  );
}
export function GuestDetailPage({ id }: { id: string }) {
  const q = useGuests();
  const [book, setBook] = useState(false);
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorAlert message={q.error.message} onRetry={() => q.refetch()} />;
  const g = q.data?.guests.find((g) => g.id === id);
  if (!g) return <EmptyState icon={Users} title="Guest not found" />;
  const rs = q.data?.reservations.filter((r) => r.email === g.email) ?? [],
    stats = guestStats(rs),
    r = rs.find((r) => r.status !== "No-show") ?? rs[0];
  return (
    <>
      <p className="mb-4 text-xs text-muted-foreground">
        <Link to="/guests">Guests</Link> / {g.name}
      </p>
      <PageHeader
        title={g.name}
        subtitle={
          <span className="flex gap-2">
            {g.tags.map((t) => (
              <OperationalPill key={t} status={t} />
            ))}
          </span>
        }
        actions={
          <>
            <Button onClick={() => setBook(true)}>
              <Plus />
              Create reservation
            </Button>
            {r && <SendMessageDialog reservationId={r.id} />}
          </>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div>
          <Section title="Overview">
            <dl className="grid gap-5 sm:grid-cols-2">
              {[
                ["Phone", g.phone],
                ["Email", g.email],
                ["Nationality", g.nationality],
                ["ID type", g.idType],
                ["Document number", g.document],
                ["Preferred language / channel", `${g.language} / ${g.channel}`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="label-caps">{k}</dt>
                  <dd className="mt-1 break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section title="Stay history">
            {rs.length ? (
              <DataTable headers={["Reservation", "Dates", "Unit", "Status", "Folio total", ""]}>
                {rs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to="/reservations/$id" params={{ id: r.id }} className="text-accent">
                        {r.code}
                      </Link>
                    </td>
                    <td className="num">
                      {formatDate(r.checkIn)}
                      <br />
                      {formatDate(r.checkOut)}
                    </td>
                    <td>{units.find((u) => u.id === r.unitId)?.name}</td>
                    <td>
                      <StatusPill status={r.status} />
                    </td>
                    <td className="num">{formatCurrency(r.total)}</td>
                    <td>
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        aria-label={`Guest portal for ${r.code}`}
                      >
                        <Link to="/portal/$token" params={{ token: portalToken(r.id) }}>
                          <ArrowUpRight />
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </DataTable>
            ) : (
              <EmptyState icon={Users} title="No stay history" />
            )}
          </Section>
          <ProfileForm guest={g} />
        </div>
        <div>
          <Section title="Lifetime value">
            <dl className="space-y-5">
              {[
                ["Completed stays", String(stats.stays)],
                ["Nights stayed", String(stats.nights)],
                ["Total spend", formatCurrency(stats.spend)],
                ["Average daily spend", formatCurrency(stats.average)],
                ["No-show / cancellation rate", `${stats.cancellationRate.toFixed(1)}%`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="label-caps">{k}</dt>
                  <dd className="num mt-1 text-xl">{v}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section title="Internal notes">
            {g.notes.length ? (
              g.notes.map((n, i) => (
                <div key={i} className="mb-4 border-b border-border pb-4">
                  <p className="whitespace-pre-wrap break-words">{n.text}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {n.author} · <span className="num">{formatDate(new Date(n.at))}</span>
                  </p>
                </div>
              ))
            ) : (
              <EmptyState icon={Users} title="No internal notes" />
            )}
          </Section>
        </div>
      </div>
      <BookingDialog open={book} onClose={() => setBook(false)} guestId={g.id} />
    </>
  );
}
function ProfileForm({ guest }: { guest: Guest }) {
  const [preferences, setPreferences] = useState(guest.preferences),
    [dietary, setDietary] = useState(guest.dietary),
    [tags, setTags] = useState(guest.tags),
    [language, setLanguage] = useState(guest.language),
    [channel, setChannel] = useState(guest.channel),
    [note, setNote] = useState(""),
    [saved, setSaved] = useState(false),
    [confirm, setConfirm] = useState(false);
  const a = useHospitalityAction();
  const save = () =>
    a.mutate(
      () =>
        api.hospitality.saveGuest(
          guest.id,
          { preferences, dietary, tags, language, channel, note },
          getStaff().role,
          getStaff().name,
        ),
      {
        onSuccess: () => {
          setSaved(true);
          setNote("");
        },
      },
    );
  return (
    <Section title="Preferences & operational notes">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (tags.some((t) => ["Caution", "Blacklisted"].includes(t) && !guest.tags.includes(t)))
            setConfirm(true);
          else save();
        }}
        onChange={() => setSaved(false)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Preferred language">
            <select
              className="h-11 rounded-md border bg-card px-3"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {["English", "Twi", "French"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field label="Preferred channel">
            <select
              className="h-11 rounded-md border bg-card px-3"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
              <option>Email</option>
              <option>SMS</option>
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-4">
          {guestTags.map((t) => (
            <label key={t} className="flex items-center gap-2">
              <Checkbox
                checked={tags.includes(t)}
                disabled={getStaff().role === "Reception" && ["Caution", "Blacklisted"].includes(t)}
                onCheckedChange={(v) => {
                  setTags(v ? [...tags, t] : tags.filter((x) => x !== t));
                  setSaved(false);
                }}
              />
              {t}
            </label>
          ))}
        </div>
        <Field label="Housekeeping preferences">
          <Textarea
            value={preferences}
            onChange={(e) => setPreferences(e.target.value)}
            maxLength={1000}
          />
        </Field>
        <Field label="Dietary requirements">
          <Textarea value={dietary} onChange={(e) => setDietary(e.target.value)} maxLength={1000} />
        </Field>
        <Field label="New internal note">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
        <Button type="submit" disabled={a.isPending}>
          <Save />
          {a.isPending ? "Saving…" : "Save preferences"}
        </Button>
        {saved && (
          <p role="status" className="text-success">
            Preferences saved · audit recorded
          </p>
        )}
        {a.isError && (
          <p role="alert" className="text-danger">
            {a.error.message}
          </p>
        )}
      </form>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Apply guest caution tag?"
        description="This tag is visible to the front desk and will be recorded in the audit log."
        onConfirm={save}
      />
    </Section>
  );
}
function BookingDialog({
  open,
  onClose,
  guestId,
}: {
  open: boolean;
  onClose: () => void;
  guestId: string;
}) {
  const a = useHospitalityAction(),
    nav = useNavigate();
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create reservation</DialogTitle>
          <DialogDescription>
            Amount is calculated from the unit rate and stay length. Payment is requested
            separately.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            a.mutate(async () => {
              const id = await api.hospitality.createBooking(
                guestId,
                {
                  unitId: String(d.get("unit")),
                  checkIn: String(d.get("from")),
                  checkOut: String(d.get("to")),
                },
                getStaff().role,
              );
              nav({ to: "/reservations/$id", params: { id } });
              onClose();
            });
          }}
        >
          <Field label="Unit">
            <select name="unit" className="h-11 rounded-md border bg-card px-3">
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} · {formatCurrency(u.rate)} / night
                </option>
              ))}
            </select>
          </Field>
          <Field label="Check-in">
            <Input type="date" name="from" required />
          </Field>
          <Field label="Check-out">
            <Input type="date" name="to" required />
          </Field>
          <Button type="submit" disabled={a.isPending}>
            {a.isPending ? "Creating…" : "Create reservation"}
          </Button>
          {a.isError && (
            <p role="alert" className="text-danger">
              {a.error.message}
            </p>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
