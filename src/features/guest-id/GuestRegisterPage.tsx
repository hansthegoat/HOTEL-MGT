import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO, startOfMonth } from "date-fns";
import { Eye, EyeOff, Printer, ShieldAlert } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getGuestRegister } from "@/lib/api/guest-id";
import { NEEDS_DB_UPDATE_MESSAGE } from "@/lib/api/rpc";
import { friendlyError } from "@/lib/errors";
import { idTypeLabel } from "./id-rules";
import { registerRange } from "./register";

const day = (iso: string) => {
  try {
    return format(parseISO(iso), "d MMM yyyy");
  } catch {
    return iso;
  }
};

/**
 * The guest register a Ghanaian inn keeps for the authorities: every check-in in a date range with name,
 * nationality, ID, room and dates. ID numbers are masked; showing them in full is recorded in the audit log.
 * Printing uses the browser (the finance-print styles hide the menus).
 */
export function GuestRegisterPage() {
  const today = format(new Date(), "yyyy-MM-dd");
  const [from, setFrom] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [to, setTo] = useState(today);
  const [full, setFull] = useState(false);
  const range = registerRange(from, to);
  const q = useQuery({
    queryKey: ["guest-register", range.ok ? range.from : "", range.ok ? range.to : "", full],
    queryFn: () => (range.ok ? getGuestRegister(range.from, range.to, full) : Promise.resolve([])),
    enabled: range.ok,
    retry: 0,
  });
  const rows = q.data ?? [];

  return (
    <PageTransition>
      <PageHeader
        title="Guest register"
        subtitle="Every check-in with the guest's ID, for the authorities."
        actions={
          <Button size="lg" variant="outline" onClick={() => window.print()} disabled={!rows.length}>
            <Printer aria-hidden /> Print
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border">
        <div>
          <label htmlFor="reg-from" className="mb-1.5 block text-[14px] font-bold">
            From
          </label>
          <Input id="reg-from" type="date" className="h-12 w-[180px]" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="reg-to" className="mb-1.5 block text-[14px] font-bold">
            To
          </label>
          <Input id="reg-to" type="date" className="h-12 w-[180px]" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button size="lg" variant={full ? "secondary" : "outline"} onClick={() => setFull(!full)}>
          {full ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {full ? "Hide full ID numbers" : "Show full ID numbers"}
        </Button>
        {full && <p className="basis-full text-[13.5px] text-muted-foreground">Showing full numbers is recorded with your name.</p>}
        {!range.ok && <p className="basis-full text-[14px] font-semibold text-danger">{range.message}</p>}
      </div>

      {q.isError ? (
        <ErrorAlert message={friendlyError(q.error) === NEEDS_DB_UPDATE_MESSAGE ? NEEDS_DB_UPDATE_MESSAGE : "Couldn't load the register."} onRetry={() => void q.refetch()} />
      ) : q.isPending && range.ok ? (
        <div className="grid gap-2" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        <section className="finance-print overflow-x-auto rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border sm:p-6">
          <div className="mb-3">
            <h2 className="font-display text-[20px] font-bold">Megalos Charis Inn: guest register</h2>
            <p className="num text-[14px] text-muted-foreground">
              {range.ok ? `${day(range.from)} to ${day(range.to)}` : ""} · {rows.length} {rows.length === 1 ? "guest" : "guests"}
            </p>
          </div>
          {!rows.length ? (
            <p className="py-6 text-[15px] text-muted-foreground">Nobody checked in between these dates.</p>
          ) : (
            <table className="w-full min-w-[860px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-border text-[13px] text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">#</th>
                  <th className="py-2 pr-3 font-semibold">Guest</th>
                  <th className="py-2 pr-3 font-semibold">Nationality</th>
                  <th className="py-2 pr-3 font-semibold">ID</th>
                  <th className="py-2 pr-3 font-semibold">Phone / address</th>
                  <th className="py-2 pr-3 font-semibold">Room</th>
                  <th className="py-2 pr-3 font-semibold">Arrived</th>
                  <th className="py-2 pr-3 font-semibold">Leaves / left</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.reservationId} className="border-b border-border align-top">
                    <td className="num py-2.5 pr-3">{i + 1}</td>
                    <td className="py-2.5 pr-3">
                      <Link to="/reservations/$id" params={{ id: r.reservationId }} className="font-bold hover:underline">
                        {r.guestName}
                      </Link>
                      {r.checkedInBy && <span className="block text-[12.5px] text-muted-foreground">Checked in by {r.checkedInBy}</span>}
                    </td>
                    <td className="py-2.5 pr-3">{r.nationality ?? "—"}</td>
                    <td className="num py-2.5 pr-3">
                      {r.idNumber ? (
                        <>
                          <span className="block text-[12.5px] text-muted-foreground">{idTypeLabel(r.idType)}</span>
                          {r.idNumber}
                        </>
                      ) : (
                        <span className="flex items-start gap-1 font-semibold text-[var(--ochre-ink)]">
                          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          No ID{r.noIdReason ? `: ${r.noIdReason}` : ""}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      {r.phone && <span className="num block">{r.phone}</span>}
                      {r.address && <span className="block text-muted-foreground">{r.address}</span>}
                      {!r.phone && !r.address && "—"}
                    </td>
                    <td className="py-2.5 pr-3">{r.unitName ?? "—"}</td>
                    <td className="num py-2.5 pr-3">{day(r.arrival)}</td>
                    <td className="num py-2.5 pr-3">
                      {day(r.departure)}
                      {r.checkedOut && <span className="block text-[12.5px] text-muted-foreground">left</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </PageTransition>
  );
}
