export type GuestEvent =
  | "On Booking Created"
  | "On Payment Requested"
  | "On Payment Confirmed"
  | "24 Hours Pre-Arrival"
  | "On Checked In"
  | "On Checked Out"
  | "On Cancellation"
  | "On Refund Processed";
const subscribers = new Set<
  (event: GuestEvent, reservationId: string, reference: string) => void
>();
export function onGuestEvent(
  fn: (event: GuestEvent, reservationId: string, reference: string) => void,
) {
  subscribers.add(fn);
}
export function emitGuestEvent(
  event: GuestEvent,
  reservationId: string,
  reference = reservationId,
) {
  subscribers.forEach((fn) => fn(event, reservationId, reference));
}
