import { format } from "date-fns";
import { PROPERTY_NAME, formatDate } from "@/lib/utils";
import { getReservations, unitById } from "@/lib/mock-data";
import { taxBreakdown, type Invoice, type Payment } from "@/lib/finance";
import { AmountDisplay, CopyReference } from "./Primitives";
// Property registration/address are intentionally unconfigured: never invent legal identifiers.
export function InvoiceLayout({
  invoice,
  payment,
  variant = "invoice",
}: {
  invoice?: Invoice | undefined;
  payment?: Payment | undefined;
  variant?: "invoice" | "credit" | "receipt";
}) {
  const r = getReservations().find(
    (r) => r.id === (invoice?.reservationId ?? payment?.reservationId),
  );
  const total = invoice?.total ?? payment?.amount ?? 0;
  const tax = taxBreakdown(total);
  const id = invoice?.id ?? `SC-RCT-${payment?.id}`;
  return (
    <article className="finance-print mx-auto min-h-[900px] w-full max-w-[794px] p-5 sm:p-12">
      <header className="mb-10 flex flex-wrap justify-between gap-6 border-b border-current pb-6">
        <div>
          <h2 className="font-serif text-[28px]">{PROPERTY_NAME}</h2>
          <p className="mt-3 text-xs">
            Property address: Not configured
            <br />
            TIN: Not configured
            <br />
            VAT registration: Not configured
          </p>
        </div>
        <div>
          <h1 className="font-serif text-[24px]">
            {variant === "credit"
              ? "CREDIT NOTE"
              : variant === "receipt"
                ? "PAYMENT RECEIPT"
                : "TAX INVOICE"}
          </h1>
          <CopyReference value={id} />
          <p className="num text-xs">
            {formatDate(new Date(invoice?.at ?? payment?.at ?? Date.now()))}
          </p>
        </div>
      </header>
      <div className="mb-8 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="label-caps">Bill to</p>
          <p className="mt-2 font-medium">{r?.guest ?? invoice?.guest ?? payment?.guest}</p>
          <p className="mt-1 text-xs">{r?.email}</p>
          <p className="num text-xs">{r?.phone}</p>
        </div>
        {r && (
          <div className="space-y-2 text-xs">
            <p>
              Check-in: <span className="num">{formatDate(r.checkIn)}</span>
            </p>
            <p>
              Check-out: <span className="num">{formatDate(r.checkOut)}</span>
            </p>
            <p>
              Unit: {unitById(r.unitId).name} · {unitById(r.unitId).type}
            </p>
            <p>
              Reservation: <span className="num">{r.code}</span>
            </p>
          </div>
        )}
      </div>
      {variant === "credit" && (
        <div className="mb-6 text-sm">
          <p>
            Original invoice: <span className="num">{invoice?.original}</span>
          </p>
          <p className="mt-2">Reason: {invoice?.reason}</p>
        </div>
      )}
      {variant === "receipt" && payment ? (
        <dl className="space-y-4 border-y border-current py-6 text-sm">
          <div className="flex justify-between">
            <dt>Amount paid</dt>
            <dd>
              <AmountDisplay amount={payment.amount} />
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>Method</dt>
            <dd>{payment.method}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-3">
            <dt>Provider reference</dt>
            <dd>
              <CopyReference value={payment.reference} />
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>Date paid</dt>
            <dd className="num">{format(new Date(payment.at), "EEE, d MMM yyyy · HH:mm")}</dd>
          </div>
        </dl>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead>
                <tr className="border-y border-current">
                  {["Description", "Qty", "Unit price", "Tax rate", "Subtotal", "Tax", "Total"].map(
                    (h) => (
                      <th key={h} className="py-3 pr-3 font-medium">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-current">
                  <td className="py-4 pr-3">
                    {variant === "credit" ? "Stay credit" : "Accommodation"}
                  </td>
                  <td className="num">1</td>
                  <td>
                    <AmountDisplay amount={tax.net} />
                  </td>
                  <td className="num">21%</td>
                  <td>
                    <AmountDisplay amount={tax.net} />
                  </td>
                  <td>
                    <AmountDisplay amount={total - tax.net} />
                  </td>
                  <td>
                    <AmountDisplay amount={total} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="ml-auto mt-8 max-w-[320px] space-y-3 text-sm">
            {[
              ["Subtotal (pre-tax)", tax.net],
              ["VAT 15%", tax.vat],
              ["NHIL 2.5%", tax.nhil],
              ["GETFund 2.5%", tax.getfund],
              ["Tourism Levy 1%", tax.tourism],
              [variant === "credit" ? "Amount credited" : "Total", total],
              [
                variant === "credit" ? "Tax reversed" : "Amount paid",
                variant === "credit" ? total - tax.net : (payment?.amount ?? total),
              ],
              [
                "Balance due",
                variant === "credit" ? 0 : Math.max(0, total - (payment?.amount ?? total)),
              ],
            ].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between gap-4">
                <span>{k}</span>
                <AmountDisplay
                  amount={Number(v)}
                  negative={variant === "credit" && k === "Amount credited"}
                />
              </div>
            ))}
          </div>
        </>
      )}
      <footer className="mt-16 border-t border-current pt-5 text-xs">
        <p>
          {variant === "receipt"
            ? `This is a receipt for a payment. For the tax invoice of the stay, see invoice ${invoice?.id ?? "issued at checkout"}.`
            : "Payment terms: Payable on departure."}
        </p>
        <p className="mt-3">Thank you</p>
        <p className="mt-3">
          Issued by Ama Owusu on{" "}
          <span className="num">
            {formatDate(new Date(invoice?.at ?? payment?.at ?? Date.now()))}
          </span>
        </p>
        <p className="mt-4 num">Page 1 of 1 · Sequential record {id}</p>
        <p className="mt-3 print:hidden">
          Mock tax schedule: supplied 15% / 2.5% / 2.5% / 1%. Legal registration and current tax
          settings require validation before issuing real invoices.
        </p>
      </footer>
    </article>
  );
}
