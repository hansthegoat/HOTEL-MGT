import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import QRCode from "qrcode";
import { format, formatDistanceToNow } from "date-fns";
import { Lock, Plus, ArrowUpRight, Send, ExternalLink } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { api, getReservations, unitById } from "@/lib/mock-data";
import { createRequest, revokeRequest, businessDate, ownsReservation } from "@/lib/finance";
import { useFinance, useFinanceAction } from "./use-finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Avatar } from "@/components/layout/UserMenu";
import {
  Section,
  Field,
  DataTable,
  Segments,
  OpsMenu,
  ConfirmDialog,
} from "@/components/operations/Primitives";
import {
  AmountDisplay,
  CopyReference,
  PaymentStatusPill,
  Facts,
  FinanceSkeleton,
  FinanceEmpty,
  PaymentTimeline,
  copyText,
} from "@/components/finance/Primitives";
import { formatDate } from "@/lib/utils";
const requestLink = (id: string) =>
  typeof window === "undefined"
    ? ""
    : `${window.location.origin}/finance/payment-requests/${encodeURIComponent(id)}?gateway=true`;
export function RequestsPage() {
  const q = useFinance();
  const [status, setStatus] = useState("All");
  const [search, setSearch] = useState("");
  const [revoke, setRevoke] = useState("");
  const a = useFinanceAction();
  const nav = useNavigate();
  const role = getStaff().role;
  const rows =
    q.data?.requests.filter(
      (r) =>
        (status === "All" || r.status === status) &&
        `${r.guest} ${r.reference}`.toLowerCase().includes(search.toLowerCase()),
    ) ?? [];
  return (
    <>
      <PageHeader
        title="Payment requests"
        subtitle="Secure payment links"
        actions={
          <Button asChild>
            <Link to="/finance/payment-requests/new">
              <Plus />
              New request
            </Link>
          </Button>
        }
      />
      <div className="mb-4 space-y-3">
        <div className="overflow-x-auto">
          <Segments
            label="Request status"
            values={["All", "Pending", "Viewed", "Paid", "Expired", "Cancelled"]}
            value={status}
            onChange={setStatus}
          />
        </div>
        <Input
          aria-label="Search requests"
          placeholder="Search guest or reference"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {q.isError ? (
        <ErrorAlert message="Payment requests could not be loaded." onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <FinanceSkeleton rows={8} />
      ) : rows.length === 0 ? (
        <FinanceEmpty
          title="No payment requests"
          filtered={status !== "All" || !!search}
          clear={() => {
            setStatus("All");
            setSearch("");
          }}
        />
      ) : (
        <DataTable headers={["Created", "Guest", "Reservation", "Amount", "Status", "Expires", ""]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="num">{format(new Date(r.created), "d MMM · HH:mm")}</td>
              <td>
                <Link
                  to="/finance/payment-requests/$id"
                  params={{ id: r.id }}
                  className="font-medium hover:text-accent"
                >
                  {r.guest}
                </Link>
              </td>
              <td>
                <Link
                  to="/reservations/$id"
                  params={{ id: r.reservationId }}
                  className="num hover:text-accent"
                >
                  {getReservations().find((x) => x.id === r.reservationId)?.code}
                </Link>
              </td>
              <td>
                <AmountDisplay amount={r.amount} />
              </td>
              <td>
                <PaymentStatusPill status={r.status} />
              </td>
              <td className="num text-xs text-muted-foreground">
                {format(new Date(r.expires), "d MMM · HH:mm")}
                <br />
                {formatDistanceToNow(new Date(r.expires), { addSuffix: true })}
              </td>
              <td>
                <OpsMenu
                  items={[
                    {
                      label: "View",
                      action: () =>
                        nav({ to: "/finance/payment-requests/$id", params: { id: r.id } }),
                    },
                    {
                      label: "Copy link",
                      action: () => copyText(requestLink(r.id)),
                      disabled: !["Pending", "Viewed"].includes(r.status),
                    },
                    {
                      label: "Revoke",
                      action: () => setRevoke(r.id),
                      disabled: !["Pending", "Viewed"].includes(r.status),
                    },
                    {
                      label: "Reissue",
                      disabled: !["Expired", "Cancelled"].includes(r.status),
                      action: () =>
                        a.run(
                          () =>
                            createRequest(
                              { reservationId: r.reservationId, hours: 24, delivery: r.delivery },
                              role,
                            ),
                          "Payment request reissued",
                          () => nav({ to: "/finance/payment-requests" }),
                        ),
                    },
                  ]}
                />
              </td>
            </tr>
          ))}
        </DataTable>
      )}
      <ConfirmDialog
        open={!!revoke}
        onClose={() => setRevoke("")}
        title="Revoke payment request?"
        description="The existing link will stop accepting payments."
        onConfirm={() => a.run(() => revokeRequest(revoke, role), "Payment request revoked")}
      />
    </>
  );
}
export function NewRequestPage({ reservationId }: { reservationId?: string | undefined }) {
  const q = useFinance();
  const nav = useNavigate();
  const a = useFinanceAction();
  const role = getStaff().role;
  const [selected, setSelected] = useState(reservationId ?? "");
  const [search, setSearch] = useState("");
  const [delivery, setDelivery] = useState("manual");
  const [hours, setHours] = useState(24);
  const rs = getReservations().filter((r) => ownsReservation(r, role));
  const r = rs.find((r) => r.id === selected);
  const balance = r ? (q.data?.folios[r.id]?.balance ?? r.balance) : 0;
  const active =
    q.data?.requests.filter(
      (q) => q.reservationId === selected && ["Pending", "Viewed"].includes(q.status),
    ) ?? [];
  const day = q.data?.days.find((d) => d.date === businessDate());
  const closed = day?.status === "Closed";
  return (
    <div className="mx-auto max-w-[640px]">
      <PageHeader title="New payment request" subtitle="Reservation folio balance" />
      {q.isError ? (
        <ErrorAlert message="Folio balances could not be loaded." onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <FinanceSkeleton detail />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!r) return;
            a.run(async () => {
              const created = await api.finance.create(
                { reservationId: r.id, delivery, hours },
                role,
              );
              nav({ to: "/finance/payment-requests/$id", params: { id: created.id } });
            }, `Payment request created · Link valid for ${hours} hours`);
          }}
        >
          <Section title="Reservation">
            <Field label="Search reservations">
              <Input
                aria-label="Search reservations"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Guest or reservation reference"
              />
            </Field>
            <Field label="Select reservation">
              <select
                required
                aria-label="Select reservation"
                className="mt-3 h-11 rounded-md border border-border bg-card px-3"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Select reservation</option>
                {rs
                  .filter(
                    (r) =>
                      `${r.guest} ${r.code}`.toLowerCase().includes(search.toLowerCase()) ||
                      r.id === selected,
                  )
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.guest} · {r.code} · GHS{" "}
                      {(q.data?.folios[r.id]?.balance ?? r.balance).toFixed(2)}
                    </option>
                  ))}
              </select>
            </Field>
            {rs.length === 0 && <FinanceEmpty title="No reservations available" />}
          </Section>
          {r && (
            <>
              <Section title="Reservation summary">
                <Facts
                  items={[
                    ["Guest", r.guest],
                    [
                      "Reservation",
                      <Link
                        to="/reservations/$id"
                        params={{ id: r.id }}
                        className="num text-accent"
                      >
                        {r.code}
                      </Link>,
                    ],
                    ["Unit", unitById(r.unitId).name],
                    [
                      "Stay",
                      <span className="num">
                        {formatDate(r.checkIn)} → {formatDate(r.checkOut)}
                      </span>,
                    ],
                  ]}
                />
                {active.map((r) => (
                  <div key={r.id} className="mt-4 border-l-2 border-warning bg-warning/10 p-3">
                    <Link
                      to="/finance/payment-requests/$id"
                      params={{ id: r.id }}
                      className="text-warning"
                    >
                      Active request {r.id} · {r.status} — reuse or revoke first
                    </Link>
                  </div>
                ))}
              </Section>
              <Section title="Amount">
                <div className="flex items-center gap-3">
                  <Lock className="size-4 text-muted-foreground" />
                  <AmountDisplay amount={balance} large />
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  This is the current folio balance. To change the amount, adjust the folio first.
                </p>
              </Section>
              <Section title="Delivery method">
                <div role="radiogroup" aria-label="Delivery method" className="space-y-3">
                  {[
                    [
                      "email",
                      "Send by email",
                      r.email
                        ? `Sent to ${r.email}`
                        : "No email on file. Add one to the guest profile or share the link manually.",
                    ],
                    ["manual", "Share link manually", "Copy and send to guest via WhatsApp or SMS"],
                  ].map(([value, title, sub]) => (
                    <label
                      key={value}
                      className="flex min-h-[76px] items-start gap-3 rounded-lg border border-border p-4"
                    >
                      <input
                        type="radio"
                        name="delivery"
                        value={value}
                        checked={delivery === value}
                        disabled={value === "email" && !r.email}
                        onChange={() => setDelivery(value ?? "manual")}
                      />
                      <span>
                        <span className="block font-medium">{title}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">{sub}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </Section>
              <Section title="Expiry">
                <Field label="Link validity">
                  <select
                    aria-label="Link validity"
                    className="h-11 rounded-md border border-border bg-card px-3"
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value))}
                  >
                    {[24, 48, 72].map((h) => (
                      <option key={h} value={h}>
                        {h} hours{h === 24 ? " (default)" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <p className="mt-2 text-xs text-muted-foreground">
                  Link expires automatically and inventory is released.
                </p>
              </Section>
              <Section title="Review">
                <ul className="space-y-3 text-[13px]">
                  <li>
                    A secure payment link will be created for <AmountDisplay amount={balance} />
                  </li>
                  <li>The guest can pay via Mobile Money, card, or verified bank transfer</li>
                  <li>The reservation is held until expiry</li>
                  <li>On verified payment, the reservation is confirmed automatically</li>
                </ul>
              </Section>
            </>
          )}
          {closed && (
            <p className="mb-4 text-danger">Business day closed. Requests cannot be posted.</p>
          )}
          <div className="sticky bottom-14 flex justify-end gap-2 border-t border-border bg-background py-4 md:bottom-0">
            <Button
              variant="ghost"
              type="button"
              onClick={() => nav({ to: "/finance/payment-requests" })}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!r || balance <= 0 || active.length > 0 || closed || a.busy}
            >
              {a.busy ? "Creating request…" : "Create payment request"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
export function RequestDetailPage({
  id,
  gateway = false,
}: {
  id: string;
  gateway?: boolean | undefined;
}) {
  const q = useFinance();
  const a = useFinanceAction();
  const role = getStaff().role;
  const nav = useNavigate();
  const r = q.data?.requests.find((r) => r.id === id);
  const guest = getReservations().find((x) => x.id === r?.reservationId);
  const [revoke, setRevoke] = useState(false);
  const [send, setSend] = useState(false);
  const [qr, setQr] = useState("");
  const [inFlight, setInFlight] = useState(false);
  const active = !!r && ["Pending", "Viewed"].includes(r.status);
  useEffect(() => {
    if (!active) return;
    QRCode.toDataURL(requestLink(id), { width: 180, margin: 1 }).then(setQr);
  }, [id, active]);
  useEffect(() => {
    if (!inFlight) return;
    const t = setTimeout(() => setInFlight(false), 4000);
    return () => clearTimeout(t);
  }, [inFlight]);
  const simulate = (outcome: "Success" | "Failure" | "Pending" | "Close browser") => {
    setInFlight(true);
    a.run(
      () => api.finance.gateway(id, outcome, role),
      outcome === "Close browser" ? "Guest closed payment page" : "Awaiting mock gateway response",
    );
  };
  if (q.isError)
    return (
      <ErrorAlert message="Payment request could not be loaded." onRetry={() => q.refetch()} />
    );
  if (q.isPending) return <FinanceSkeleton detail />;
  if (!r || !guest) return <FinanceEmpty title="Payment request not found" />;
  return (
    <>
      <PageHeader
        title={r.id}
        subtitle={
          <span className="flex flex-wrap items-center gap-3">
            <AmountDisplay amount={r.amount} large />
            <PaymentStatusPill status={r.status} />
            <span className="num text-xs">
              Expires {formatDistanceToNow(new Date(r.expires), { addSuffix: true })}
            </span>
          </span>
        }
        actions={
          <>
            {active && (
              <>
                <Button variant="ghost" onClick={() => copyText(requestLink(id))}>
                  Copy link
                </Button>
                <Button variant="ghost" onClick={() => setSend(true)}>
                  Send again
                </Button>
                <Button variant="ghost" onClick={() => setRevoke(true)}>
                  Revoke
                </Button>
              </>
            )}
            {r.status === "Paid" && r.paymentId && (
              <Button asChild variant="outline">
                <Link to="/finance/payments/$id" params={{ id: r.paymentId }}>
                  View payment
                  <ArrowUpRight />
                </Link>
              </Button>
            )}
            {["Expired", "Cancelled"].includes(r.status) && (
              <Button
                onClick={() =>
                  a.run(() => {
                    const next = createRequest(
                      { reservationId: r.reservationId, delivery: r.delivery, hours: 24 },
                      role,
                    );
                    nav({ to: "/finance/payment-requests/$id", params: { id: next.id } });
                  }, "Payment request reissued")
                }
              >
                Reissue
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div>
          <Section title="Request details">
            <div className="mb-6 flex items-center gap-3">
              <Avatar name={guest.guest} />
              <div>
                <p className="font-medium">{guest.guest}</p>
                <p className="text-xs text-muted-foreground">{guest.email}</p>
              </div>
            </div>
            <Facts
              items={[
                [
                  "Reservation",
                  <Link
                    to="/reservations/$id"
                    params={{ id: guest.id }}
                    className="num text-accent"
                  >
                    {guest.code}
                  </Link>,
                ],
                ["Amount", <AmountDisplay amount={r.amount} />],
                ["Provider reference", <CopyReference value={r.reference} />],
                ["Delivery", r.delivery === "email" ? "Email" : "Shared link"],
                [
                  "Created at",
                  <span className="num">
                    {format(new Date(r.created), "EEE, d MMM yyyy · HH:mm")}
                  </span>,
                ],
                [
                  "Expires at",
                  <span className="num">
                    {format(new Date(r.expires), "EEE, d MMM yyyy · HH:mm")}
                  </span>,
                ],
              ]}
            />
          </Section>
          <Section title="Status timeline">
            <PaymentTimeline events={r.events} />
          </Section>
          {r.status !== "Paid" && (
            <div className="rounded-md border border-info/20 bg-info/10 p-4 text-[13px] text-info">
              Payment is confirmed only after the gateway webhook verifies. Do not mark paid
              manually — this request will resolve automatically.
            </div>
          )}
          {import.meta.env.DEV && active && (
            <Section
              title="Mock gateway"
              action={
                <span className="rounded border border-border px-1.5 text-[10px] text-muted-foreground">
                  DEV
                </span>
              }
            >
              <div className="rounded-lg border border-dashed border-border p-4">
                <p className="mb-4 text-xs text-muted-foreground">Simulate gateway response:</p>
                <div className="flex flex-wrap gap-2">
                  {(["Success", "Failure", "Pending", "Close browser"] as const).map((v) => (
                    <Button
                      key={v}
                      variant={v === "Success" ? "outline" : "ghost"}
                      disabled={inFlight}
                      onClick={() => simulate(v)}
                    >
                      {v}
                    </Button>
                  ))}
                </div>
                {inFlight && (
                  <p role="status" className="mt-3 text-xs text-muted-foreground">
                    Waiting for mock webhook…
                  </p>
                )}
                {gateway && (
                  <p className="mt-3 text-xs text-muted-foreground">Mock payment page opened.</p>
                )}
              </div>
            </Section>
          )}
        </div>
        <div>
          <Section title="Payment link">
            {active ? (
              <>
                <CopyReference value={requestLink(id)} />
                <div className="mt-4 flex h-[180px] w-[180px] items-center justify-center rounded-md border border-border bg-card">
                  {qr && <img src={qr} width={180} height={180} alt={`QR code for ${id}`} />}
                </div>
                <Button className="mt-4" variant="outline" onClick={() => setSend(true)}>
                  <Send />
                  Send to guest
                </Button>
                {import.meta.env.DEV && (
                  <Button
                    className="mt-3"
                    variant="ghost"
                    onClick={() => simulate("Success")}
                    disabled={inFlight}
                  >
                    <ExternalLink />
                    Open mock payment page
                  </Button>
                )}
              </>
            ) : (
              <p className="text-muted-foreground">Link no longer active</p>
            )}
          </Section>
          <Section title="Guest">
            <p className="font-medium">{guest.guest}</p>
            <p className="mt-2 text-xs text-muted-foreground">{guest.email}</p>
            <p className="num mt-1 text-xs text-muted-foreground">{guest.phone}</p>
          </Section>
          <Section title="Audit">
            <PaymentTimeline events={r.events} />
          </Section>
        </div>
      </div>
      <ConfirmDialog
        open={revoke}
        onClose={() => setRevoke(false)}
        title="Revoke payment request?"
        description="The payment link will no longer accept payment."
        onConfirm={() => a.run(() => revokeRequest(id, role), "Payment request revoked")}
      />
      <Sheet open={send} onOpenChange={setSend}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Send payment request</SheetTitle>
            <SheetDescription>Email composer preview — mock delivery</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <Field label="To">
              <Input value={guest.email} readOnly />
            </Field>
            <Field label="Subject">
              <Input value={`Payment request · ${guest.code}`} readOnly />
            </Field>
            <p className="text-[13px]">
              Dear {guest.guest}, your current balance is <AmountDisplay amount={r.amount} />. Your
              secure payment link expires {formatDate(new Date(r.expires))}.
            </p>
            <CopyReference value={requestLink(id)} />
            <Button
              disabled={a.busy}
              onClick={() =>
                a.run(
                  () => {
                    r.events.push({
                      text: "Sent again (mock)",
                      actor: role,
                      at: new Date().toISOString(),
                    });
                    return api.finance.gateway(id, "Success", role);
                  },
                  "Mock request sent · awaiting verified response",
                  () => setSend(false),
                )
              }
            >
              <Send />
              Send mock request
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
