import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { getReservations } from "@/lib/mock-data";
import { aging, ownerFinance, writeOff } from "@/lib/finance";
import { formatDate, formatCurrency } from "@/lib/utils";
import { useFinance, useFinanceAction } from "./use-finance";
import { exportRows } from "./export";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Avatar } from "@/components/layout/UserMenu";
import { DataTable, Segments, OpsMenu, ConfirmDialog } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  PaymentStatusPill,
  FinanceSkeleton,
  FinanceEmpty,
} from "@/components/finance/Primitives";
import { toast } from "sonner";
export function OutstandingPage() {
  const q = useFinance();
  const a = useFinanceAction();
  const nav = useNavigate();
  const role = getStaff().role;
  const [bucket, setBucket] = useState("All");
  const [search, setSearch] = useState("");
  const [corporate, setCorporate] = useState(false);
  const [selected, setSelected] = useState("");
  const base = getReservations().filter((r) => (q.data?.folios[r.id]?.balance ?? 0) > 0);
  const rows = base.filter((r) => {
    const age = aging(r.id);
    return (
      `${r.guest} ${r.code}`.toLowerCase().includes(search.toLowerCase()) &&
      (!corporate || r.source === "Corporate") &&
      (bucket === "All" ||
        (bucket === "0–7 days" && age <= 7) ||
        (bucket === "8–30 days" && age >= 8 && age <= 30) ||
        (bucket === "31+ days" && age >= 31))
    );
  });
  return (
    <>
      <PageHeader
        title="Outstanding balances"
        subtitle={`${formatCurrency(base.reduce((n, r) => n + (q.data?.folios[r.id]?.balance ?? 0), 0))} across ${base.length} reservations`}
        actions={
          <Button
            variant="ghost"
            onClick={() =>
              exportRows(
                "outstanding",
                rows.map((r) => ({
                  guest: r.guest,
                  reference: r.code,
                  balance: q.data?.folios[r.id]?.balance,
                  age: aging(r.id),
                })),
              )
            }
          >
            <Download />
            Export
          </Button>
        }
      />
      <div className="mb-4 space-y-3">
        <div className="overflow-x-auto">
          <Segments
            label="Age bucket"
            values={["All", "0–7 days", "8–30 days", "31+ days"]}
            value={bucket}
            onChange={setBucket}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <Input
            className="min-w-[200px] flex-1"
            aria-label="Search outstanding"
            placeholder="Guest or reference"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {ownerFinance(role) && (
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={corporate}
                onChange={(e) => setCorporate(e.target.checked)}
              />
              Corporate accounts only
            </label>
          )}
        </div>
      </div>
      {q.isError ? (
        <ErrorAlert
          message="Outstanding balances could not be loaded."
          onRetry={() => q.refetch()}
        />
      ) : q.isPending ? (
        <FinanceSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <FinanceEmpty
          title="No outstanding balances — all folios are settled"
          filtered={bucket !== "All" || !!search || corporate}
          clear={() => {
            setBucket("All");
            setSearch("");
            setCorporate(false);
          }}
        />
      ) : (
        <DataTable
          headers={["Guest", "Reservation", "Departure", "Balance", "Age bucket", "Source", ""]}
        >
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <div className="flex items-center gap-3">
                  <Avatar name={r.guest} />
                  <div>
                    {r.guest}
                    <p className="num text-xs text-muted-foreground">{r.phone}</p>
                  </div>
                </div>
              </td>
              <td>
                <Link to="/reservations/$id" params={{ id: r.id }} className="num text-accent">
                  {r.code}
                </Link>
              </td>
              <td className="num">{formatDate(r.checkOut)}</td>
              <td className={aging(r.id) > 30 ? "text-danger" : ""}>
                <AmountDisplay amount={q.data?.folios[r.id]?.balance ?? 0} />
              </td>
              <td>
                <PaymentStatusPill
                  status={aging(r.id) <= 7 ? "0–7" : aging(r.id) <= 30 ? "8–30" : "31+"}
                />
              </td>
              <td>{r.source}</td>
              <td>
                <OpsMenu
                  items={[
                    {
                      label: "Send reminder",
                      action: () => toast.success("Mock reminder queued", { description: r.email }),
                    },
                    {
                      label: "Create payment request",
                      action: () =>
                        nav({ to: "/finance/payment-requests/new", search: { reservation: r.id } }),
                    },
                    ...(ownerFinance(role)
                      ? [{ label: "Write off", action: () => setSelected(r.id) }]
                      : []),
                  ]}
                />
              </td>
            </tr>
          ))}
        </DataTable>
      )}
      <ConfirmDialog
        open={!!selected}
        onClose={() => setSelected("")}
        title="Write off bad debt?"
        description={`Fixed balance ${formatCurrency(q.data?.folios[selected]?.balance ?? 0)}. This posts an audited owner-approved reversal.`}
        requireReason
        freeReason
        onConfirm={(reason) =>
          a.run(() => writeOff(selected, reason, role), "Bad debt written off")
        }
      />
    </>
  );
}
