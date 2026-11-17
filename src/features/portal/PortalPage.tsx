import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Phone, MapPin, Wifi, KeyRound, Save, CreditCard } from "lucide-react";
import { api } from "@/lib/mock-data";
import { formatDate, formatCurrency } from "@/lib/utils";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Section, Field, LoadingState } from "@/components/operations/Primitives";
export function PortalPage({ token }: { token: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hospitality", "portal", token],
    queryFn: () => api.hospitality.portal(token),
    retry: false,
    refetchInterval: 2000,
  });
  const [file, setFile] = useState(""),
    [fileError, setFileError] = useState(""),
    [contact, setContact] = useState(false);
  const register = useMutation({
    mutationFn: (d: FormData) =>
      api.hospitality.register(token, {
        arrival: String(d.get("arrival")),
        companions: String(d.get("companions")),
        requests: String(d.get("requests")),
        document: file,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hospitality", "portal", token] }),
  });
  const pay = useMutation({
    mutationFn: () => api.hospitality.pay(token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hospitality", "portal", token] }),
  });
  const d = q.data;
  return (
    <main className="min-h-dvh bg-background">
      <div className="mx-auto max-w-[760px] px-5 py-8 sm:px-8">
        <header className="mb-8 flex items-center justify-between border-b border-border pb-6">
          <p className="font-serif text-3xl">Megalos Charis Inn</p>
          <span className="text-xs text-muted-foreground">Guest portal · Demo</span>
        </header>
        {q.isPending ? (
          <LoadingState view="phone" />
        ) : q.isError ? (
          <ErrorAlert message={q.error.message} onRetry={() => q.refetch()} />
        ) : (
          d && (
            <>
              <PageHeader
                title={`Welcome, ${d.reservation.guest.split(" ")[0]}`}
                subtitle={d.reservation.code}
              />
              <StatusPill status={d.reservation.status} />
              <Section title="Your reservation">
                <dl className="grid grid-cols-2 gap-5">
                  <div>
                    <dt className="label-caps">Check-in</dt>
                    <dd className="num mt-2">{formatDate(d.reservation.checkIn)}</dd>
                  </div>
                  <div>
                    <dt className="label-caps">Check-out</dt>
                    <dd className="num mt-2">{formatDate(d.reservation.checkOut)}</dd>
                  </div>
                  <div>
                    <dt className="label-caps">Unit type</dt>
                    <dd className="mt-2">{d.unit.type}</dd>
                  </div>
                  <div>
                    <dt className="label-caps">Property</dt>
                    <dd className="mt-2">{String(d.property.identity["name"])} · Accra, Ghana</dd>
                  </div>
                </dl>
                <Button
                  className="mt-5"
                  variant="outline"
                  onClick={() => {
                    const phone = String(d.property.contact["phone"] || "");
                    if (phone) window.location.href = `tel:${phone}`;
                    else setContact(true);
                  }}
                >
                  <Phone />
                  Contact reception
                </Button>
                {contact && (
                  <p className="mt-3 text-sm">
                    {String(d.property.contact["email"])} · Reception phone is not configured.
                  </p>
                )}
              </Section>
              <Section title="Pre-arrival registration">
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!fileError) register.mutate(new FormData(e.currentTarget));
                  }}
                >
                  <Field label="Estimated arrival time">
                    <select
                      name="arrival"
                      required
                      defaultValue={d.registration?.arrival ?? d.reservation.arrivalTime}
                      className="h-11 rounded-md border bg-card px-3"
                    >
                      {Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`).map(
                        (t) => (
                          <option key={t}>{t}</option>
                        ),
                      )}
                    </select>
                  </Field>
                  <Field label="ID document (simulated upload)">
                    <Input
                      aria-label="ID document"
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (
                          f &&
                          (f.size > 5 * 1024 * 1024 ||
                            !["image/jpeg", "image/png", "application/pdf"].includes(f.type))
                        ) {
                          setFileError("Choose a JPG, PNG or PDF up to 5 MB.");
                          setFile("");
                        } else {
                          setFileError("");
                          setFile(f?.name ?? "");
                        }
                      }}
                    />
                  </Field>
                  {fileError && (
                    <p role="alert" className="text-danger">
                      {fileError}
                    </p>
                  )}
                  {(file || d.registration?.document) && (
                    <p className="break-all text-xs text-muted-foreground">
                      {file || d.registration?.document} · filename only, document not stored
                    </p>
                  )}
                  <Field label="Companion names">
                    <Textarea
                      name="companions"
                      defaultValue={d.registration?.companions ?? ""}
                      maxLength={500}
                    />
                  </Field>
                  <Field label="Special requests">
                    <Textarea
                      name="requests"
                      defaultValue={d.registration?.requests ?? ""}
                      maxLength={1000}
                    />
                  </Field>
                  <Button disabled={register.isPending || !!fileError} type="submit">
                    <Save />
                    {register.isPending ? "Saving…" : "Submit registration"}
                  </Button>
                  {register.isSuccess || d.registration?.submitted ? (
                    <p role="status" className="text-success">
                      Registration saved for reception
                    </p>
                  ) : null}
                  {register.isError && (
                    <p role="alert" className="text-danger">
                      {register.error.message}
                    </p>
                  )}
                </form>
              </Section>
              <Section title="Directions & check-in">
                <div className="flex items-start gap-3">
                  <MapPin className="size-5 shrink-0" />
                  <div>
                    <p>
                      {String(d.property.address["street"] || "Street address not configured")}
                      <br />
                      Accra, Ghana
                    </p>
                    {d.property.address["street"] && (
                      <Button asChild variant="outline" className="mt-3">
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.property.address["street"]}, Accra, Ghana`)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Get directions
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
                <div className="mt-5 flex gap-3">
                  <KeyRound className="size-5 shrink-0" />
                  <p>
                    {d.reservation.status === "Checked In"
                      ? `Your ${d.unit.name} is ready. Collect your key from reception. Digital key delivery is not connected.`
                      : "Check-in instructions and key collection become available after reception checks you in."}
                  </p>
                </div>
                <div className="mt-5 flex gap-3">
                  <Wifi className="size-5 shrink-0" />
                  <p>WiFi details are provided by reception on arrival.</p>
                </div>
              </Section>
              <Section title="House rules">
                <ul className="list-disc space-y-2 pl-5">
                  <li>Demo house rules · quiet hours from 22:00 to 07:00.</li>
                  <li>Demo house rules · no smoking inside units.</li>
                  <li>Check-out at {String(d.property.operations["checkOut"] || "11:00")}.</li>
                </ul>
              </Section>
              <Section title="Your folio">
                <DataTablePortal label="Accommodation & posted charges" amount={d.charges} />
                <DataTablePortal
                  label="Payments and ledger credits"
                  amount={d.charges - d.balance}
                />
                <div className="mt-4 flex justify-between border-t border-border pt-4">
                  <span>Balance due</span>
                  <span className="num font-medium">{formatCurrency(d.balance)}</span>
                </div>
                {d.balance > 0 ? (
                  <Button
                    className="mt-5 w-full"
                    disabled={pay.isPending || d.request?.status === "Viewed"}
                    onClick={() => pay.mutate()}
                  >
                    <CreditCard />
                    {d.request?.status === "Viewed"
                      ? "Awaiting simulated confirmation"
                      : "Open payment simulation"}
                  </Button>
                ) : (
                  <p role="status" className="mt-5 text-success">
                    Your folio is settled. Thank you.
                  </p>
                )}
                {pay.isError && (
                  <p role="alert" className="mt-3 text-danger">
                    {pay.error.message}
                  </p>
                )}
                {pay.isSuccess && d.balance > 0 && (
                  <p role="status" className="mt-3 text-xs text-muted-foreground">
                    Mock gateway verification in progress. No real funds are collected.
                  </p>
                )}
              </Section>
            </>
          )
        )}
      </div>
    </main>
  );
}
function DataTablePortal({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <span>{label}</span>
      <span className="num shrink-0">{formatCurrency(amount)}</span>
    </div>
  );
}
