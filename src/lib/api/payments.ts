import { friendlyError } from "../errors";
import { callRpc, NeedsDatabaseUpdateError } from "./rpc";

/**
 * Taking money at the front desk. The inn is cashless:
 *  - MoMo and card go through Paystack. Nothing is connected yet, so startPaystackPayment throws.
 *  - Bank transfer is for companies: Finance, a manager or the owner records it from the bank statement,
 *    a second person confirms it, and only then does the bill go down.
 * The server decides everything that matters; the browser sends ids, amounts and a request id so a double tap records once.
 * Never retried automatically: callers use retry: 0.
 */

export type OnlineMethod = "momo" | "card";

export class PaystackNotConnectedError extends Error {
  constructor() {
    super("Paystack is not connected yet.");
    this.name = "PaystackNotConnectedError";
  }
}

/**
 * The one place MoMo and card payments will start. Today it always throws PaystackNotConnectedError, and the
 * dialog shows a calm "not connected yet" state: nothing is recorded and nothing is marked paid.
 *
 * Planned flow, once the owner's Paystack account exists:
 *  1. This function calls a Supabase Edge Function (`paystack-charge`) with the booking id, the amount, the method
 *     and the request id. The Edge Function checks the caller's role, reads what the booking owes, and creates the
 *     Paystack charge using the SECRET key, which lives only in the function's secrets and never in the browser.
 *     MoMo: Paystack sends a prompt to the guest's phone. Card: it returns a payment link for the guest.
 *     The function records a PENDING payment row carrying Paystack's reference.
 *  2. The guest pays on their own phone or card page.
 *  3. Paystack calls our webhook (a second Edge Function). It verifies the signature, checks the reference and
 *     amount against the pending row, and only then marks the payment confirmed and lowers the folio and booking
 *     balance (the same effect as confirm_payment, with no staff member involved).
 *  4. The app only listens: the bill updates by itself. The browser NEVER marks a MoMo or card payment as paid.
 */
export async function startPaystackPayment(_input: {
  reservationId: string;
  amount: number;
  method: OnlineMethod;
  requestId: string;
}): Promise<never> {
  throw new PaystackNotConnectedError();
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
  if (isPaystackNotConnected(err)) return "Paystack is not connected yet, so nothing was started.";
  return friendlyError(err);
}
