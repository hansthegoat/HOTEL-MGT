/**
 * Pure helpers for the Paystack flow: Ghana phone numbers, the three networks, what Paystack's status words mean for
 * staff, and how an error from the Edge Function becomes one plain sentence. No network, no browser: easy to test.
 */

export type Network = "mtn" | "telecel" | "airteltigo";

export const NETWORKS: { id: Network; label: string }[] = [
  { id: "mtn", label: "MTN" },
  { id: "telecel", label: "Telecel" },
  { id: "airteltigo", label: "AirtelTigo" },
];

/** Ghana number as Paystack wants it: 10 digits starting with 0. Accepts 024 123 4567, 24 123 4567, +233 24 123 4567. */
export function normalizeGhanaPhone(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("233")) d = d.slice(3);
  if (d.length === 9) d = `0${d}`;
  return /^0\d{9}$/.test(d) ? d : null;
}

/** 0241234567 shown as 024 123 4567. Anything else is returned as typed. */
export function formatGhanaPhone(raw: string): string {
  const n = normalizeGhanaPhone(raw);
  return n ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : raw;
}

const PREFIXES: Record<Network, string[]> = {
  mtn: ["024", "025", "053", "054", "055", "059"],
  telecel: ["020", "050"],
  airteltigo: ["026", "027", "056", "057"],
};

/** A good first guess at the network from the number's first digits. People can still change it. */
export function guessNetwork(raw: string): Network | undefined {
  const n = normalizeGhanaPhone(raw);
  if (!n) return undefined;
  const p = n.slice(0, 3);
  return (Object.keys(PREFIXES) as Network[]).find((k) => PREFIXES[k].includes(p));
}

export const networkLabel = (n: Network) => NETWORKS.find((x) => x.id === n)?.label ?? n;

/** Where a started payment stands, in words the app understands. */
export type StartState =
  | "waiting" // the guest has a prompt on their phone, or Paystack is still working: wait and watch
  | "needs_code" // Paystack asked for a code the guest received
  | "link" // card / deposit: a payment link for the guest
  | "paid" // Paystack already says paid (a repeat of an earlier tap)
  | "failed";

export function mapStartStatus(status: unknown): StartState {
  switch (String(status ?? "").toLowerCase()) {
    case "link":
      return "link";
    case "send_otp":
    case "send_pin":
    case "send_voucher":
      return "needs_code";
    case "success":
    case "confirmed":
      return "paid";
    case "failed":
    case "abandoned":
    case "reversed":
      return "failed";
    default: // pending, pay_offline, ongoing, queued, anything new
      return "waiting";
  }
}

/** What the payments row says, for the watching step. */
export type RowState = "pending" | "confirmed" | "failed";

export function mapRowStatus(status: unknown): RowState {
  const s = String(status ?? "").toLowerCase();
  if (s === "confirmed") return "confirmed";
  if (s === "failed" || s === "abandoned" || s === "cancelled") return "failed";
  return "pending";
}

export const PAYSTACK_NOT_SWITCHED_ON_MESSAGE = "Paystack is not switched on yet. The owner needs to finish setting it up.";

/** Codes the Edge Function sends back when it cannot work at all (nothing deployed, no key, database script missing). */
const NOT_ON_CODES = ["paystack_not_configured", "database_not_updated"];

export function isNotSwitchedOn(status: number | undefined, code: string | undefined): boolean {
  return status === 404 || (code !== undefined && NOT_ON_CODES.includes(code));
}

/** Plain sentence for a failure reported by the Edge Function (its own text is already written for people). */
export function startErrorMessage(code: string | undefined, serverText: string | undefined, status?: number): string {
  if (isNotSwitchedOn(status, code)) return PAYSTACK_NOT_SWITCHED_ON_MESSAGE;
  if (code === "bad_phone") return "That phone number does not look right. Use the 10 digits, for example 024 123 4567.";
  if (code === "bad_network") return "Choose the guest's network first.";
  if (code === "otp_rejected") return "That code was not accepted. Check it and try again.";
  if (status === 401) return "Your session has ended. Sign in again.";
  if (status === 403) return "You are not allowed to take this payment.";
  if (serverText) return serverText;
  return "Could not reach Paystack. Nothing was charged. Try again.";
}

/** How long we keep watching for the guest, and how often we look. */
export const WATCH_EVERY_MS = 3000;
export const WATCH_FOR_MS = 120_000;

/** Pending too long: stop spinning and tell staff plainly. */
export const watchExpired = (startedAt: number, now: number) => now - startedAt >= WATCH_FOR_MS;

/** A message staff can read to the guest or paste into SMS/WhatsApp. No sending happens here. */
export function paymentLinkMessage(input: { guest: string; amount: number; link: string }): string {
  const cedis = input.amount.toLocaleString("en-GH", { minimumFractionDigits: input.amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  return `Hello ${input.guest.split(" ")[0] ?? ""}, please pay GH₵ ${cedis} to Megalos Charis Inn using this secure link: ${input.link}`;
}
