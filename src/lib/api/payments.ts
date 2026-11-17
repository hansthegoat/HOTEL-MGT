import { friendlyError } from "../errors";
import { callRpc, NeedsDatabaseUpdateError } from "./rpc";

/**
 * Taking money at the front desk. Cash only for now: MoMo and card will arrive through Paystack.
 * The server decides everything that matters (the open drawer, the balance, the receipt number);
 * the browser sends the booking, the amount and a request id so a double tap records once.
 * Never retried automatically: the dialog calls this with retry: 0.
 */

export interface CashPaymentResult {
  paymentId: string;
  receiptNo: string;
  amount: number;
  /** What the booking still owes after this payment. */
  balance: number;
  /** false when this was a repeat of an earlier tap and nothing new was recorded. */
  changed: boolean;
}

interface Row {
  payment_id?: unknown;
  receipt_no?: unknown;
  amount?: unknown;
  balance?: unknown;
  changed?: unknown;
}

export async function recordCashPayment(reservationId: string, amount: number, requestId: string): Promise<CashPaymentResult> {
  const r = await callRpc<Row>("record_cash_payment", {
    p_reservation_id: reservationId,
    p_amount: amount,
    p_request_id: requestId,
  });
  return {
    paymentId: String(r.payment_id),
    receiptNo: String(r.receipt_no ?? ""),
    amount: Number(r.amount ?? amount),
    balance: Number(r.balance ?? 0),
    changed: r.changed !== false,
  };
}

export const PAYMENTS_NOT_SWITCHED_ON_MESSAGE = "Taking payments is not switched on yet. The owner needs to turn it on first.";
export const NO_DRAWER_MESSAGE = "Open your cash drawer first";

/** True when the database script has not been applied yet. */
export const paymentsNotSwitchedOn = (err: unknown): boolean => err instanceof NeedsDatabaseUpdateError;

/** True when the server refused because the person has no open cash drawer. */
export const needsOpenDrawer = (err: unknown): boolean =>
  typeof err === "object" && err !== null && (err as { message?: unknown }).message === NO_DRAWER_MESSAGE;

/** One plain sentence for any payment error. */
export function paymentError(err: unknown): string {
  return paymentsNotSwitchedOn(err) ? PAYMENTS_NOT_SWITCHED_ON_MESSAGE : friendlyError(err);
}
