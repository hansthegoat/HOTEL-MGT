import { FunctionsFetchError } from "@supabase/supabase-js";
import { friendlyError } from "../errors";
import { supabase } from "../supabase";
import { callRpc, NeedsDatabaseUpdateError } from "./rpc";
import {
  PAYSTACK_NOT_SWITCHED_ON_MESSAGE,
  isNotSwitchedOn,
  mapRowStatus,
  mapStartStatus,
  normalizeGhanaPhone,
  startErrorMessage,
  type Network,
  type RowState,
  type StartState,
} from "./paystack-map";

/**
 * Taking money at the front desk. The inn is cashless:
 *  - MoMo and card go through Paystack (Edge Functions paystack-init and paystack-webhook). If they are not deployed or the
 *    key is not set, startPaystackPayment throws PaystackNotConnectedError and the app says so calmly.
 *  - Bank transfer is for companies: Finance, a manager or the owner records it from the bank statement,
 *    a second person confirms it, and only then does the bill go down.
 * The server decides everything that matters; the browser sends ids, amounts and a request id so a double tap records once.
 * Never retried automatically: callers use retry: 0.
 */

export type OnlineMethod = "momo" | "card";

export class PaystackNotConnectedError extends Error {
  constructor() {
    super(PAYSTACK_NOT_SWITCHED_ON_MESSAGE);
    this.name = "PaystackNotConnectedError";
  }
}

export interface PaystackStart {
  paymentId: string;
  /** Paystack reference, e.g. MCI-PS-3F9A1C2B4D5E. */
  reference: string;
  receiptNo: string;
  amount: number;
  state: StartState;
  /** Paystack's own words for the guest's prompt, when it sent some. */
  displayText?: string | undefined;
  /** Card and deposit links: the page the guest opens to pay. */
  link?: string | undefined;
  /** true when this was a repeat of an earlier tap and nothing new was started. */
  repeat: boolean;
}

interface InitBody {
  paymentId?: string;
  reference?: string;
  receiptNo?: string;
  amount?: number;
  status?: string;
  displayText?: string | null;
  authorizationUrl?: string;
  repeat?: boolean;
  error?: string;
  code?: string;
}

/** Calls the paystack-init Edge Function. A failed call becomes an Error carrying one plain sentence. */
async function callInit(body: Record<string, unknown>): Promise<InitBody> {
  const { data, error } = await supabase.functions.invoke("paystack-init", { body });
  if (error) {
    let status: number | undefined;
    let parsed: InitBody = {};
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      status = ctx.status;
      try {
        parsed = (await ctx.clone().json()) as InitBody;
      } catch {
        /* not JSON */
      }
    } else if (error instanceof FunctionsFetchError) {
      // The function could not be reached at all: not deployed yet, or no connection. Offline is handled by the caller.
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw error;
      throw new PaystackNotConnectedError();
    }
    if (isNotSwitchedOn(status, parsed.code)) throw new PaystackNotConnectedError();
    throw new Error(startErrorMessage(parsed.code, parsed.error, status));
  }
  return (data ?? {}) as InitBody;
}

/**
 * Starts a MoMo or card payment (or a deposit link) through the paystack-init Edge Function.
 *  - The function checks who you are and what is owed, records a PENDING payment, then asks Paystack.
 *  - MoMo: Paystack sends the guest an approval prompt; state is "waiting" (or "needs_code").
 *  - Card / deposit link: state is "link" and `link` is the page the guest pays on.
 *  - The app then only WATCHES the payment (getPaymentState). It NEVER marks a payment paid itself: only
 *    Paystack's verified word, through the webhook function, can do that.
 * Throws PaystackNotConnectedError when the function is not deployed, the key is not set, or the database script is missing.
 */
export async function startPaystackPayment(input: {
  reservationId: string;
  amount: number;
  method: OnlineMethod;
  purpose?: "bill" | "deposit";
  requestId: string;
  phone?: string;
  network?: Network;
}): Promise<PaystackStart> {
  const phone = input.phone ? normalizeGhanaPhone(input.phone) : null;
  const r = await callInit({
    action: "start",
    reservationId: input.reservationId,
    amount: input.amount,
    method: input.method,
    purpose: input.purpose ?? "bill",
    requestId: input.requestId,
    phone,
    network: input.network,
  });
  return {
    paymentId: String(r.paymentId ?? ""),
    reference: String(r.reference ?? ""),
    receiptNo: String(r.receiptNo ?? ""),
    amount: Number(r.amount ?? input.amount),
    state: r.authorizationUrl ? "link" : mapStartStatus(r.status),
    displayText: r.displayText ?? undefined,
    link: r.authorizationUrl,
    repeat: r.repeat === true,
  };
}

/** Sends the code a guest was asked for (some networks do this). Returns where the payment stands now. */
export async function submitPaystackOtp(reference: string, otp: string): Promise<StartState> {
  const r = await callInit({ action: "otp", reference, otp });
  return mapStartStatus(r.status);
}

export interface PaymentState {
  status: RowState;
  receiptNo: string;
  failureReason?: string | undefined;
}

/** Reads the payment row (read-only). The webhook is the only thing that changes it. */
export async function getPaymentState(paymentId: string): Promise<PaymentState> {
  const { data, error } = await supabase
    .from("payments")
    .select("status, receipt_no, failure_reason")
    .eq("id", paymentId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("That payment could not be found.");
  const row = data as { status?: unknown; receipt_no?: unknown; failure_reason?: unknown };
  return {
    status: mapRowStatus(row.status),
    receiptNo: String(row.receipt_no ?? ""),
    failureReason: typeof row.failure_reason === "string" ? row.failure_reason : undefined,
  };
}

export const isPaystackNotConnected = (err: unknown): boolean => err instanceof PaystackNotConnectedError;

export interface BankTransferInput {
  reservationId: string;
  amount: number;
  /** The reference from the bank statement. */
  bankReference: string;
  /** The date the money reached the bank, yyyy-MM-dd. */
  paidOn: string;
  requestId: string;
  /** The company that paid. */
  payerName?: string;
}

export interface BankTransferResult {
  paymentId: string;
  receiptNo: string;
  amount: number;
  /** "pending" until a second person confirms. */
  status: string;
  /** false when this was a repeat of an earlier tap and nothing new was recorded. */
  changed: boolean;
}

interface Row {
  payment_id?: unknown;
  receipt_no?: unknown;
  amount?: unknown;
  status?: unknown;
  changed?: unknown;
}

export async function recordBankTransfer(input: BankTransferInput): Promise<BankTransferResult> {
  const r = await callRpc<Row>("record_bank_transfer", {
    p_reservation_id: input.reservationId,
    p_amount: input.amount,
    p_bank_reference: input.bankReference.trim(),
    p_paid_on: input.paidOn,
    p_request_id: input.requestId,
    p_payer_name: input.payerName?.trim() || null,
  });
  return {
    paymentId: String(r.payment_id),
    receiptNo: String(r.receipt_no ?? ""),
    amount: Number(r.amount ?? input.amount),
    status: String(r.status ?? "pending"),
    changed: r.changed !== false,
  };
}

export const BANK_TRANSFERS_NOT_SWITCHED_ON_MESSAGE = "Bank transfers are not switched on yet. The owner needs to turn them on first.";

/** True when the database script for bank transfers has not been applied yet. */
export const bankTransfersNotSwitchedOn = (err: unknown): boolean => err instanceof NeedsDatabaseUpdateError;

/** One plain sentence for any payment error. */
export function paymentError(err: unknown): string {
  if (bankTransfersNotSwitchedOn(err)) return BANK_TRANSFERS_NOT_SWITCHED_ON_MESSAGE;
  if (isPaystackNotConnected(err)) return "Paystack is not switched on yet, so nothing was started.";
  return friendlyError(err);
}
