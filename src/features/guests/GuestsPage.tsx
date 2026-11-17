import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Users, Plus, Save, ArrowUpRight } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { getUnits } from "@/lib/api/operations";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Section, DataTable, LoadingState, Field, OperationalPill } from "@/components/operations/Primitives";
import { parseISO, differenceInCalendarDays } from "date-fns";
import { toast } from "sonner";

export function GuestsPage() {
  const [search, setSearch] = useState("");
  
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["guests"],
    queryFn: async () => {
      const { data: guests, error: gError } = await supabase.from("guests").select("*");
      if (gError) throw gError;
      const { data: reservations, error: rError } = await supabase.from("reservations").select("*");
      if (rError) throw rError;
      return { guests, reservations };
    }
  });

  const rows = data?.guests.filter(g => 
    `${g.full_name} ${g.email} ${g.phone}`.toLowerCase().includes(search.toLowerCase())
  ) ?? [];

  return (
    <>
      <PageHeader title="Guests" subtitle="Guest relationships and stay history" />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <Input
          className="sm:max-w-md"
          placeholder="Search name, phone or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      
      {isLoading ? (
        <LoadingState view="Table" />
      ) : isError ? (
        <ErrorAlert message={error.message} onRetry={() => refetch()} />
      ) : !rows.length ? (
        <EmptyState icon={Users} title="No matching guests" />
      ) : (
        <DataTable headers={["Guest", "Contact", "Total stays", "Last stay", ""]}>
          {rows.map((g) => {
            const guestRes = (data?.reservations ?? []).filter(r => r.guest_id === g.id);
            const lastStay = guestRes.length > 0 ? guestRes[guestRes.length - 1].check_in : null;
            return (
              <tr key={g.id}>
                <td>
                  <Link className="font-medium hover:underline" to="/guests/$id" params={{ id: g.id }}>
                    {g.full_name}
                  </Link>
                </td>
                <td>
                  <p>{g.phone || "—"}</p>
                  <p className="text-xs text-muted-foreground">{g.email || "—"}</p>
                </td>
                <td className="num">{guestRes.length}</td>
                <td className="num">{lastStay ? formatDate(parseISO(lastStay)) : "—"}</td>
                <td>
                  <Button variant="ghost" size="icon" asChild>
                    <Link to="/guests/$id" params={{ id: g.id }}><ArrowUpRight /></Link>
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
  const [book, setBook] = useState(false);
  const qc = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["guests"],
    queryFn: async () => {
      const { data: guests, error: gError } = await supabase.from("guests").select("*");
      if (gError) throw gError;
      const { data: reservations, error: rError } = await supabase.from("reservations").select("*");
      if (rError) throw rError;
      return { guests, reservations };
    }
  });

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorAlert message={error.message} onRetry={() => refetch()} />;

  const g = data?.guests.find((guest) => guest.id === id);
  if (!g) return <EmptyState icon={Users} title="Guest not found" />;

  const rs = data?.reservations.filter((r) => r.guest_id === g.id) ?? [];

  return (
    <>
      <p className="mb-4 text-xs text-muted-foreground">
        <Link to="/guests">Guests</Link> / {g.full_name}
      </p>
      <PageHeader
        title={g.full_name}
        subtitle={g.email}
        actions={<Button onClick={() => setBook(true)}><Plus /> Create reservation</Button>}
      />
      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div>
          <Section title="Overview">
            <dl className="grid gap-5 sm:grid-cols-2">
              {[
                ["Phone", g.phone || "—"],
                ["Email", g.email || "—"],
                ["Joined", formatDate(parseISO(g.created_at))],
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
              <DataTable headers={["Dates", "Status", "Balance", ""]}>
                {rs.map((r) => (
                  <tr key={r.id}>
                    <td className="num">
                      {formatDate(parseISO(r.check_in))} → {formatDate(parseISO(r.check_out))}
                    </td>
                    <td>
                      <span className="capitalize">{r.status.replace("_", " ")}</span>
                    </td>
                    <td className="num">{formatCurrency(r.balance)}</td>
                    <td>
                      <Button asChild variant="ghost" size="icon">
                        <Link to="/reservations/$id" params={{ id: r.id }}><ArrowUpRight /></Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </DataTable>
            ) : (
              <EmptyState icon={Users} title="No stay history" />
            )}
          </Section>
        </div>
      </div>
      <BookingDialog open={book} onClose={() => setBook(false)} guestId={g.id} onSuccess={() => qc.invalidateQueries()} />
    </>
  );
}

function BookingDialog({ open, onClose, guestId, onSuccess }: { open: boolean; onClose: () => void; guestId: string; onSuccess: () => void }) {
  const nav = useNavigate();
  const { data: units } = useQuery({ queryKey: ["units"], queryFn: getUnits });
  const [isSubmitting, setIsSubmitting] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create reservation</DialogTitle>
          <DialogDescription>Select a unit and dates. Overlaps are blocked automatically.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setIsSubmitting(true);
            const d = new FormData(e.currentTarget);
            
            try {
              const unitId = String(d.get("unit"));
              const checkIn = String(d.get("from"));
              const checkOut = String(d.get("to"));

              // Calculate nights and total price
              const nights = differenceInCalendarDays(parseISO(checkOut), parseISO(checkIn));
              const selectedUnit = units?.find(u => u.id === unitId);
              const rate = selectedUnit?.rate || 500;
              const total = nights * rate;

              // Check for overlaps
              const { data: overlaps } = await supabase.from("reservations").select("id")
                .eq("unit_id", unitId)
                .gte("check_out", checkIn)
                .lte("check_in", checkOut);

              if (overlaps && overlaps.length > 0) throw new Error("This unit is already booked for those dates.");

              const { data: property } = await supabase.from("properties").select("id").limit(1).single();

              // 1. Create Reservation
              const { data: newRes, error } = await supabase.from("reservations").insert({
                property_id: property?.id,
                guest_id: guestId,
                unit_id: unitId,
                check_in: checkIn,
                check_out: checkOut,
                status: "confirmed",
                balance: total
              }).select().single();

              if (error) throw error;

              // 2. Create Folio
              const { data: newFolio } = await supabase.from("folios").insert({
                reservation_id: newRes.id,
                balance: total,
                status: "open"
              }).select().single();

              // 3. Create Room Charge
              if (newFolio) {
                await supabase.from("charges").insert({
                  folio_id: newFolio.id,
                  description: `${nights} nights · ${selectedUnit?.name}`,
                  amount: total
                });
              }

              toast.success("Reservation created!");
              onSuccess();
              nav({ to: "/reservations/$id", params: { id: newRes.id } });
              onClose();
            } catch (err: any) {
              toast.error("Could not book", { description: err.message });
            } finally {
              setIsSubmitting(false);
            }
          }}
        >
          <Field label="Unit">
            <select name="unit" required className="h-11 rounded-md border bg-card px-3">
              {units?.map((u) => (
                <option key={u.id} value={u.id}>{u.name} · {u.type}</option>
              ))}
            </select>
          </Field>
          <Field label="Check-in">
            <Input type="date" name="from" required />
          </Field>
          <Field label="Check-out">
            <Input type="date" name="to" required />
          </Field>
          <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Creating…" : "Create reservation"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}