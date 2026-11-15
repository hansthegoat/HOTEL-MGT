import { addDays, format, startOfDay, differenceInCalendarDays } from "date-fns";
import { getReservations, updateReservation, type Reservation } from "./mock-data";
import type { Role } from "./operations";
import { emitGuestEvent } from "./guest-events";
import { computeRefundApproval } from "./configuration";

// MOCK ONLY. These checks are scaffolding, not a browser security boundary.
// Phase 7 must enforce authorization, immutable posting and signature verification server-side.
export type PaymentStatus =
  "Confirmed" | "Pending Verification" | "Failed" | "Refunded" | "Reversed";
export type RequestStatus = "Pending" | "Viewed" | "Paid" | "Expired" | "Cancelled";
export type Method = "MoMo" | "Card" | "Bank Transfer";
export interface Trail {
  text: string;
  at: string;
  actor: string;
}
export interface Payment {
  id: string;
  reservationId: string;
  guest: string;
  amount: number;
  method: Method;
  reference: string;
  transactionId: string;
  idempotencyKey: string;
  beneficiary: string;
  status: PaymentStatus;
  at: string;
  businessDate: string;
  fee: number;
  before: number;
  verified: string;
  events: Trail[];
  supportsSource: boolean;
}
export interface PaymentRequest {
  id: string;
  reservationId: string;
  guest: string;
  amount: number;
  reference: string;
  status: RequestStatus;
  created: string;
  expires: string;
  delivery: string;
  paymentId?: string;
  events: Trail[];
}
export interface Refund {
  id: string;
  paymentId: string;
  amount: number;
  beneficiary: string;
  reference: string;
  reason: string;
  notes: string;
  at: string;
  status: "Processing" | "Completed" | "Pending Approval" | "Failed";
  approval: "None" | "Owner" | "Owner + Finance";
  manual?: boolean;
  evidence?: string;
  actor: string;
}
export interface Exception {
  id: string;
  paymentId: string;
  type: string;
  severity: string;
  description: string;
  status: "Open" | "Investigating" | "Resolved" | "Snoozed";
  reason: string;
  events: Trail[];
}
export interface Invoice {
  id: string;
  reservationId: string;
  guest: string;
  at: string;
  total: number;
  status: "Issued" | "Credit-noted" | "Voided";
  original?: string;
  reason?: string;
  paymentId?: string;
}
export interface BusinessDay {
  date: string;
  status: "Open" | "Closed";
  variance: number;
  closedAt?: string;
  actor?: string;
  reopenedAt?: string;
  reason?: string;
}
export interface Match {
  paymentId: string;
  status: string;
  providerAmount: number;
  providerReference: string;
  reason?: string;
}
export interface Finance {
  payments: Payment[];
  requests: PaymentRequest[];
  refunds: Refund[];
  exceptions: Exception[];
  invoices: Invoice[];
  creditNotes: Invoice[];
  folios: Record<string, { charges: number; balance: number; writtenOff: number }>;
  days: BusinessDay[];
  matches: Match[];
  audit: Trail[];
  approvals: { id: string; refundId: string; level: string; status: string }[];
}
export const businessDate = () => format(new Date(), "yyyy-MM-dd");
const stamp = () => new Date().toISOString();
const event = (text: string, actor = "System", at = stamp()): Trail => ({ text, actor, at });
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const fullFinance = (role: Role) => ["Manager", "Owner", "Finance/Admin"].includes(role);
export const ownerFinance = (role: Role) => role === "Owner" || role === "Finance/Admin";
export const manualOwner = (role: Role) => role === "Owner";
export function canFinanceVisit(role: Role, path: string) {
  return (
    fullFinance(role) ||
    (role === "Reception" &&
      (path.startsWith("/finance/payment-requests") || /^\/finance\/payments\/[^/]+$/.test(path)))
  );
}
export function ownsReservation(r: Reservation, role: Role) {
  return role !== "Reception" || r.source === "Direct" || r.source === "Walk-in";
}
let state: Finance | undefined;
let sequence = 20;
const processing = new Map<string, ReturnType<typeof setTimeout>>();
function seed(): Finance {
  const rs = getReservations();
  const reservation = (guest: string) =>
    rs.find((r) => r.guest === guest && r.status !== "No-show") ?? rs[0];
  const date = (days: number, time: string) => {
    const d = addDays(startOfDay(new Date()), days);
    const [h, m] = time.split(":").map(Number);
    d.setHours(h ?? 0, m ?? 0);
    return d.toISOString();
  };
  const data: [string, number, Method, PaymentStatus, number, string, string][] = [
    ["Akosua Mensah", 1872, "MoMo", "Confirmed", 0, "14:32", "PSK-2401-AF82"],
    ["Kwame Osei", 4200, "Card", "Confirmed", 0, "11:15", "PSK-2401-KO91"],
    ["Fatima Abubakar", 576, "MoMo", "Pending Verification", 0, "15:40", "PSK-2401-FA33"],
    ["Sarah Johnson", 1500, "Card", "Confirmed", 0, "09:20", "PSK-2401-SJ77"],
    ["Yaw Boateng", 2160, "Card", "Confirmed", -1, "18:45", "PSK-2401-YB12"],
    ["Ama Owusu", 960, "MoMo", "Confirmed", -1, "14:10", "PSK-2410-AA55"],
    ["Daniel Appiah", 480, "Card", "Refunded", -3, "10:20", "PSK-2409-DA88"],
    ["Nana Adjei", 2880, "Bank Transfer", "Confirmed", 0, "10:00", "MANUAL-BT-2401"],
  ];
  const folios: Finance["folios"] = Object.fromEntries(
    rs.map((r) => [r.id, { charges: r.total, balance: r.balance, writtenOff: 0 }]),
  );
  const payments = data.map(
    ([guest, amount, method, status, offset, time, reference], i): Payment => {
      const r = reservation(guest);
      if (!r) throw Error("Missing reservation");
      folios[r.id] = {
        charges: amount,
        balance: status === "Pending Verification" ? amount : status === "Refunded" ? 240 : 0,
        writtenOff: 0,
      };
      const at = date(offset, time);
      const initiated = new Date(new Date(at).getTime() - 36000).toISOString();
      return {
        id: `P-00${i + 1}`,
        reservationId: r.id,
        guest,
        amount,
        method,
        status,
        reference,
        at,
        businessDate: format(new Date(at), "yyyy-MM-dd"),
        transactionId: `TX-${reference}`,
        idempotencyKey: `payment:${reference}:GHS:${amount}`,
        beneficiary:
          method === "MoMo"
            ? "MTN MoMo ••• 4471"
            : method === "Card"
              ? "Card •••• 4242 · expires 09/27"
              : "Bank •••• 8804",
        fee: 0,
        before: amount,
        verified:
          method === "Bank Transfer"
            ? "Verified by owner manual override (exception)"
            : "Verified gateway webhook",
        supportsSource: method !== "Bank Transfer",
        events: [
          event("Initiated", "Mock server", initiated),
          event("Sent to provider", "System", initiated),
          event("Guest redirected to gateway", "System", initiated),
          ...(status !== "Pending Verification"
            ? [
                event("Webhook received", "Gateway", at),
                event("Signature verified", "Mock gateway", at),
                event("Amount matched", "Mock server", at),
                event("Posted to folio", "Mock server", at),
              ]
            : []),
        ],
      };
    },
  );
  const abena = reservation("Abena Frimpong");
  if (abena) folios[abena.id] = { charges: 1152, balance: 1152, writtenOff: 0 };
  const requests = [payments[0], payments[2]].flatMap((p, i): PaymentRequest[] =>
    p
      ? [
          {
            id: `PR-00${i + 1}`,
            reservationId: p.reservationId,
            guest: p.guest,
            amount: p.amount,
            reference: p.reference,
            status: i === 0 ? "Paid" : "Viewed",
            created: date(0, "09:00"),
            expires: date(1, "09:00"),
            delivery: "email",
            paymentId: p.id,
            events: [
              event("Created"),
              event("Sent to guest"),
              event("Guest opened link"),
              ...(i === 0
                ? [event("Payment initiated"), event("Webhook received"), event("Confirmed")]
                : []),
            ],
          },
        ]
      : [],
  );
  if (abena)
    requests.push({
      id: "PR-003",
      reservationId: abena.id,
      guest: abena.guest,
      amount: 1152,
      reference: "PSK-PR-003",
      status: "Pending",
      created: stamp(),
      expires: new Date(Date.now() + 22 * 3600000).toISOString(),
      delivery: "manual",
      events: [event("Created")],
    });
  const p3 = payments[2];
  const invoices: Invoice[] = [
    { id: "SC-INV-2410-0038", guest: "Ama Owusu", total: 960, paymentId: "P-006" },
    { id: "SC-INV-2410-0039", guest: "Daniel Appiah", total: 480, paymentId: "P-007" },
    { id: "SC-INV-2411-0040", guest: "Akosua Mensah", total: 1872, paymentId: "P-001" },
  ].map((i) => ({
    ...i,
    reservationId: reservation(i.guest)?.id ?? "",
    at: stamp(),
    status: "Issued",
  }));
  return {
    payments,
    requests,
    folios,
    refunds: [
      {
        id: "RF-001",
        paymentId: "P-007",
        amount: 240,
        beneficiary: payments[6]?.beneficiary ?? "",
        reference: payments[6]?.reference ?? "",
        reason: "Guest requested — cancelled 1 of 2 nights",
        notes: "",
        at: date(-3, "12:00"),
        status: "Completed",
        approval: "None",
        actor: "Ama Owusu",
      },
    ],
    exceptions: p3
      ? [
          {
            id: "E-001",
            paymentId: p3.id,
            type: "Amount mismatch",
            severity: "High",
            description:
              "Provider confirms GHS 576.00, HMS records GHS 576.00 — but reference on webhook does not match folio",
            status: "Open",
            reason: "",
            events: [event("Reference mismatch detected")],
          },
        ]
      : [],
    invoices,
    creditNotes: [
      {
        id: "SC-CN-2410-0001",
        reservationId: reservation("Daniel Appiah")?.id ?? "",
        guest: "Daniel Appiah",
        total: 240,
        at: date(-3, "12:00"),
        status: "Issued",
        original: "SC-INV-2409-0031",
        reason: "Guest requested — cancelled 1 of 2 nights",
        paymentId: "P-007",
      },
    ],
    days: Array.from({ length: 30 }, (_, i) => ({
      date: format(addDays(new Date(), -i), "yyyy-MM-dd"),
      status: i === 0 ? "Open" : "Closed",
      variance: 0,
      ...(i ? { closedAt: date(-i, "03:04"), actor: "Ama Owusu" } : {}),
    })),
    matches: payments.map((p) => ({
      paymentId: p.id,
      status: p.status === "Pending Verification" ? "Reference mismatch" : "Matched",
      providerAmount: p.amount,
      providerReference: p.status === "Pending Verification" ? "PSK-UNMATCHED-FA33" : p.reference,
    })),
    audit: [],
    approvals: [],
  };
}
export function getFinance(): Finance {
  state ??= seed();
  return state;
}
export function resetFinance() {
  processing.forEach(clearTimeout);
  processing.clear();
  state = undefined;
  sequence = 20;
}
export function termsLocked(reservationId: string) {
  return getFinance().payments.some(
    (p) =>
      p.reservationId === reservationId && ["Confirmed", "Refunded", "Reversed"].includes(p.status),
  );
}
export function refundable(paymentId: string) {
  const s = getFinance();
  const p = s.payments.find((p) => p.id === paymentId);
  return p
    ? Math.round(
        (p.amount -
          s.refunds
            .filter((r) => r.paymentId === paymentId && r.status !== "Failed")
            .reduce((sum, r) => sum + r.amount, 0)) *
          100,
      ) / 100
    : 0;
}
export function refundApproval(amount: number, booking: number) {
  return computeRefundApproval(amount, booking);
}
export function aging(reservationId: string) {
  const r = getReservations().find((r) => r.id === reservationId);
  return r ? Math.max(0, differenceInCalendarDays(new Date(), r.checkOut)) : 0;
}
function requireRole(role: Role) {
  if (!fullFinance(role)) throw Error("Finance access required");
}
function requireOpen(date: string) {
  if (getFinance().days.find((d) => d.date === date)?.status !== "Open")
    throw Error("Business day is closed");
}
function requireReservation(id: string, role: Role) {
  const r = getReservations().find((r) => r.id === id);
  if (!r || !ownsReservation(r, role) || (!fullFinance(role) && role !== "Reception"))
    throw Error("Reservation access denied");
  return r;
}
function trail(text: string, actor: string) {
  getFinance().audit.push(event(text, actor));
}
function expire() {
  getFinance().requests.forEach((r) => {
    if (["Pending", "Viewed"].includes(r.status) && new Date(r.expires).getTime() <= Date.now()) {
      r.status = "Expired";
      r.events.push(event("Expired; inventory hold released"));
    }
  });
}
export function financeSnapshot(role: Role) {
  if (!fullFinance(role) && role !== "Reception") throw Error("Finance access denied");
  expire();
  const s = structuredClone(getFinance());
  if (role === "Reception") {
    const ids = new Set(
      getReservations()
        .filter((r) => ownsReservation(r, role))
        .map((r) => r.id),
    );
    s.requests = s.requests.filter((r) => ids.has(r.reservationId));
    s.payments = s.payments
      .filter((p) => ids.has(p.reservationId))
      .map((p) => ({
        ...p,
        beneficiary: "Restricted",
        verified: "",
        events: [],
        transactionId: "",
        idempotencyKey: "",
        fee: 0,
      }));
    s.refunds = [];
    s.exceptions = [];
    s.invoices = [];
    s.creditNotes = [];
    s.matches = [];
    s.audit = [];
    s.approvals = [];
    s.days = [];
    s.folios = Object.fromEntries(Object.entries(s.folios).filter(([id]) => ids.has(id)));
  }
  return s;
}
export function createRequest(
  input: { reservationId: string; delivery: string; hours: number },
  role: Role,
) {
  const r = requireReservation(input.reservationId, role);
  requireOpen(businessDate());
  if (![24, 48, 72].includes(input.hours)) throw Error("Invalid expiry");
  if (!["email", "manual"].includes(input.delivery) || (input.delivery === "email" && !r.email))
    throw Error("Invalid delivery");
  expire();
  const s = getFinance();
  const amount = s.folios[r.id]?.balance ?? r.balance;
  if (amount <= 0) throw Error("Folio is settled");
  if (s.requests.some((q) => q.reservationId === r.id && ["Pending", "Viewed"].includes(q.status)))
    throw Error("Revoke or reuse the existing active request");
  // No caller-supplied amount. The mock service recomputes from the ledger at creation.
  const id = `PR-${String(++sequence).padStart(3, "0")}`;
  const q: PaymentRequest = {
    id,
    reservationId: r.id,
    guest: r.guest,
    amount,
    reference: `PSK-${id}`,
    status: "Pending",
    created: stamp(),
    expires: new Date(Date.now() + input.hours * 3600000).toISOString(),
    delivery: input.delivery,
    events: [
      event("Created", "Mock server"),
      event("Sent to guest", input.delivery === "email" ? "Email delivery" : "Link shared"),
    ],
  };
  s.requests.push(q);
  trail(`Created ${id} from folio balance`, "Staff");
  emitGuestEvent("On Payment Requested", r.id, q.id);
  return structuredClone(q);
}
// Isolated DEV gateway adapter. No UI command accepts a Paid status or a posted amount.
export function openMockGateway(
  id: string,
  outcome: "Success" | "Failure" | "Pending" | "Close browser",
  role: Role,
) {
  const s = getFinance();
  const q = s.requests.find((q) => q.id === id);
  if (!q) throw Error("Request not found");
  requireReservation(q.reservationId, role);
  requireOpen(businessDate());
  expire();
  if (!["Pending", "Viewed"].includes(q.status)) throw Error("Link is no longer active");
  if (processing.has(id)) return;
  q.status = "Viewed";
  q.events.push(event("Guest opened link", "Mock gateway"));
  if (outcome === "Close browser") {
    q.events.push(event("Guest closed browser", "Mock gateway"));
    return;
  }
  q.events.push(event("Payment initiated", "Mock gateway"));
  const timer = setTimeout(() => {
    processing.delete(id);
    if (q.status === "Cancelled" || q.status === "Expired") return;
    if (outcome === "Pending") {
      q.events.push(event("Provider verification pending", "Mock gateway"));
      return;
    }
    if (outcome === "Failure") {
      q.events.push(event("Provider declined payment", "Mock gateway"));
      const p = makePayment(q, "Failed");
      s.payments.push(p);
      q.paymentId = p.id;
      return;
    }
    const providerEvent = {
      reference: q.reference,
      amount: q.amount,
      currency: "GHS",
      verified: true,
    };
    postVerified(q, providerEvent);
  }, 3000);
  processing.set(id, timer);
}
function makePayment(q: PaymentRequest, status: PaymentStatus): Payment {
  return {
    id: `P-${String(++sequence).padStart(3, "0")}`,
    reservationId: q.reservationId,
    guest: q.guest,
    amount: q.amount,
    reference: q.reference,
    transactionId: `TX-${q.reference}`,
    idempotencyKey: `payment:${q.reference}:GHS:${q.amount}`,
    beneficiary: "MTN MoMo ••• 4471",
    method: "MoMo",
    status,
    at: stamp(),
    businessDate: businessDate(),
    fee: 0,
    before: getFinance().folios[q.reservationId]?.balance ?? q.amount,
    verified: "Verified gateway webhook (mock)",
    supportsSource: true,
    events: [
      event("Initiated", "Mock server"),
      event("Sent to provider"),
      event("Guest redirected to gateway"),
    ],
  };
}
function postVerified(
  q: PaymentRequest,
  e: { reference: string; amount: number; currency: string; verified: boolean },
) {
  const s = getFinance();
  requireOpen(businessDate());
  if (!e.verified || e.reference !== q.reference || e.amount !== q.amount || e.currency !== "GHS")
    throw Error("Gateway verification failed");
  if (q.status === "Paid") return;
  if (!["Pending", "Viewed"].includes(q.status) || Date.now() >= new Date(q.expires).getTime())
    return;
  const p =
    s.payments.find((p) => p.id === q.paymentId && p.status === "Pending Verification") ??
    makePayment(q, "Confirmed");
  if (s.payments.some((other) => other.id !== p.id && other.idempotencyKey === p.idempotencyKey))
    return;
  const balance = s.folios[q.reservationId]?.balance ?? 0;
  if (balance < e.amount) {
    q.events.push(event("Amount no longer matches folio; exception raised"));
    s.exceptions.push({
      id: `E-${++sequence}`,
      paymentId: p.id,
      type: "Amount mismatch",
      severity: "High",
      description: "Request amount exceeds current folio balance",
      status: "Open",
      reason: "",
      events: [event("Folio changed")],
    });
    return;
  }
  p.status = "Confirmed";
  p.at = stamp();
  p.businessDate = businessDate();
  p.events.push(
    event("Webhook received", "Gateway"),
    event("Signature verified", "Mock gateway"),
    event("Amount matched", "Mock server"),
    event("Posted to folio", "Mock server"),
  );
  if (!s.payments.some((x) => x.id === p.id)) s.payments.push(p);
  const f = s.folios[q.reservationId];
  if (f) f.balance = Math.round((balance - p.amount) * 100) / 100;
  q.status = "Paid";
  q.paymentId = p.id;
  q.events.push(event("Webhook received", "Gateway"), event("Confirmed", "Mock server"));
  s.matches = s.matches.filter((m) => m.paymentId !== p.id);
  s.matches.push({
    paymentId: p.id,
    status: "Matched",
    providerAmount: p.amount,
    providerReference: p.reference,
  });
  s.exceptions
    .filter((e) => e.paymentId === p.id)
    .forEach((e) => {
      e.status = "Resolved";
      e.reason = "Verified gateway reference matched";
      e.events.push(event("Resolved by gateway verification"));
    });
  updateReservation(q.reservationId, { status: "Confirmed", balance: f?.balance ?? 0 });
  trail(`Posted ${p.id} from verified mock gateway`, "Mock server");
  emitGuestEvent("On Payment Confirmed", q.reservationId, p.id);
}
export function requestRefund(
  input: { paymentId: string; amount: number; reason: string; notes: string; confirmed: boolean },
  role: Role,
) {
  requireRole(role);
  requireOpen(businessDate());
  const s = getFinance();
  const p = s.payments.find((p) => p.id === input.paymentId);
  if (!p || !["Confirmed", "Refunded"].includes(p.status))
    throw Error("Only confirmed payments can be refunded");
  if (!p.supportsSource) throw Error("Provider cannot refund to source; owner exception required");
  if (
    !Number.isFinite(input.amount) ||
    input.amount <= 0 ||
    Math.round(input.amount * 100) !== input.amount * 100 ||
    input.amount > refundable(p.id)
  )
    throw Error("Amount exceeds refundable balance or is invalid");
  if (!input.confirmed || input.reason.trim().length < 3)
    throw Error("Source confirmation and reason required");
  const approval = refundApproval(input.amount, s.folios[p.reservationId]?.charges ?? p.amount);
  const r: Refund = {
    id: `RF-${++sequence}`,
    paymentId: p.id,
    amount: input.amount,
    beneficiary: p.beneficiary,
    reference: p.reference,
    reason: input.reason,
    notes: input.notes,
    at: stamp(),
    status: approval === "None" ? "Processing" : "Pending Approval",
    approval,
    actor: role,
  };
  s.refunds.push(r);
  if (approval !== "None")
    s.approvals.push({
      id: `AP-${++sequence}`,
      refundId: r.id,
      level: approval,
      status: "Pending",
    });
  else
    processing.set(
      r.id,
      setTimeout(() => {
        processing.delete(r.id);
        completeRefund(r);
      }, 5000),
    );
  trail(`Refund ${r.id} to original source; ${approval} approval`, role);
  return structuredClone(r);
}
function completeRefund(r: Refund) {
  const s = getFinance();
  const p = s.payments.find((p) => p.id === r.paymentId);
  if (!p) return;
  r.status = "Completed";
  emitGuestEvent("On Refund Processed", p.reservationId, r.id);
  p.status = "Refunded";
  p.events.push(event(`Refund completed ${r.id}`, "Mock gateway"));
  const f = s.folios[p.reservationId];
  if (f) f.balance += r.amount;
  const inv = s.invoices.find((i) => i.paymentId === p.id);
  if (inv) {
    inv.status = "Credit-noted";
    s.creditNotes.push({
      id: `SC-CN-${format(new Date(), "yyMM")}-${String(s.creditNotes.length + 1).padStart(4, "0")}`,
      reservationId: p.reservationId,
      guest: p.guest,
      total: r.amount,
      at: stamp(),
      status: "Issued",
      original: inv.id,
      reason: r.reason,
      paymentId: p.id,
    });
  }
}
export function manualRefund(
  input: {
    paymentId: string;
    reason: string;
    evidence: string;
    beneficiary: string;
    responsibility: boolean;
    phrase: string;
  },
  role: Role,
) {
  if (!manualOwner(role)) throw Error("Owner required");
  requireOpen(businessDate());
  const p = getFinance().payments.find((p) => p.id === input.paymentId);
  if (!p || p.supportsSource || p.status !== "Confirmed")
    throw Error("Manual exception unavailable");
  if (
    input.phrase !== "REFUND EXCEPTION" ||
    !input.responsibility ||
    input.reason.trim().length < 10 ||
    !input.evidence.trim() ||
    !input.beneficiary.trim()
  )
    throw Error("Exception evidence and typed confirmation required");
  const amount = refundable(p.id);
  if (amount <= 0) throw Error("No refundable balance");
  const r: Refund = {
    id: `RF-${++sequence}`,
    paymentId: p.id,
    amount,
    beneficiary: input.beneficiary,
    reference: p.reference,
    reason: input.reason,
    notes: "Manual exception; owner responsibility accepted",
    at: stamp(),
    status: "Pending Approval",
    approval: "Owner + Finance",
    manual: true,
    evidence: input.evidence,
    actor: role,
  };
  getFinance().refunds.push(r);
  getFinance().approvals.push({
    id: `AP-${++sequence}`,
    refundId: r.id,
    level: "Independent finance review of owner exception",
    status: "Pending",
  });
  trail(`Manual refund exception ${r.id}: ${input.reason}; evidence ${input.evidence}`, role);
  return r;
}
export function closeDay(date: string, phrase: string, role: Role) {
  requireRole(role);
  const s = getFinance();
  const day = s.days.find((d) => d.date === date);
  if (
    !day ||
    day.status !== "Open" ||
    day.variance !== 0 ||
    s.matches.some(
      (m) =>
        m.status !== "Matched" &&
        s.payments.find((p) => p.id === m.paymentId)?.businessDate === date,
    ) ||
    s.requests.some((q) => processing.has(q.id))
  )
    throw Error("Resolve all variances and unmatched transactions before closing");
  if (phrase !== "close business day") throw Error("Typed confirmation required");
  day.status = "Closed";
  day.closedAt = stamp();
  day.actor = role;
  trail(`Closed ${date}`, role);
}
export function reopenDay(date: string, reason: string, role: Role) {
  if (!ownerFinance(role) || reason.trim().length < 10)
    throw Error("Owner or Finance/Admin and reason required");
  const d = getFinance().days.find((d) => d.date === date);
  if (!d || d.status !== "Closed") throw Error("Day is not closed");
  d.status = "Open";
  d.reopenedAt = stamp();
  d.actor = role;
  d.reason = reason;
  trail(`Reopened ${date}: ${reason}`, role);
}
export function reconcile(paymentId: string, action: string, reason: string, role: Role) {
  requireRole(role);
  if (reason.trim().length < 10) throw Error("Provide a specific reason");
  const s = getFinance();
  const p = s.payments.find((p) => p.id === paymentId);
  if (!p) throw Error("Payment not found");
  requireOpen(p.businessDate);
  if (action === "Investigate") {
    const ex = s.exceptions.find((e) => e.paymentId === paymentId);
    if (ex) {
      ex.status = "Investigating";
      ex.reason = reason;
      ex.events.push(event("Investigating", role));
    }
    trail(`Investigate ${paymentId}: ${reason}`, role);
    return;
  }
  if (p.status === "Pending Verification")
    throw Error("Pending payment must be rechecked with the provider, not marked matched manually");
  if (p.amount > 500 && !ownerFinance(role)) throw Error("Owner review required above GHS 500");
  const match = s.matches.find((m) => m.paymentId === paymentId);
  if (match) {
    match.status = "Matched";
    match.reason = reason;
  }
  trail(`Reconciled ${paymentId}: ${reason}`, role);
}
export function revokeRequest(id: string, role: Role) {
  const q = getFinance().requests.find((q) => q.id === id);
  if (!q) throw Error("Request not found");
  requireReservation(q.reservationId, role);
  if (!["Pending", "Viewed"].includes(q.status)) throw Error("Request is not active");
  q.status = "Cancelled";
  q.events.push(event("Revoked", role));
  trail(`Revoked ${id}`, role);
}
export function writeOff(id: string, reason: string, role: Role) {
  if (!ownerFinance(role) || reason.trim().length < 10)
    throw Error("Owner or Finance/Admin and reason required");
  requireOpen(businessDate());
  const f = getFinance().folios[id];
  if (!f || f.balance <= 0) throw Error("No outstanding balance");
  f.writtenOff += f.balance;
  f.balance = 0;
  updateReservation(id, { balance: 0 });
  trail(`Bad debt written off ${id}: ${reason}`, role);
}
export function voidInvoice(id: string, reason: string, role: Role) {
  if (role !== "Owner" || reason.trim().length < 10) throw Error("Owner and reason required");
  const i = getFinance().invoices.find((i) => i.id === id);
  if (!i || i.status !== "Issued") throw Error("Invoice not available");
  i.status = "Voided";
  trail(`Voided ${id}: ${reason}`, role);
}
export function issueCreditNote(id: string, reason: string, role: Role) {
  if (!ownerFinance(role) || reason.trim().length < 10)
    throw Error("Finance/Admin or Owner and reason required");
  requireOpen(businessDate());
  const i = getFinance().invoices.find((i) => i.id === id);
  if (!i || i.status !== "Issued") throw Error("Invoice not available");
  i.status = "Credit-noted";
  const c: Invoice = {
    ...i,
    id: `SC-CN-${format(new Date(), "yyMM")}-${String(getFinance().creditNotes.length + 1).padStart(4, "0")}`,
    at: stamp(),
    status: "Issued",
    original: i.id,
    reason,
  };
  getFinance().creditNotes.push(c);
  trail(`Issued ${c.id}: ${reason}`, role);
  return c;
}
export function taxBreakdown(total: number) {
  const net = total / 1.21;
  const vat = net * 0.15,
    nhil = net * 0.025,
    getfund = net * 0.025;
  const tourism = total - net - vat - nhil - getfund;
  return { net, vat, nhil, getfund, tourism, total };
}
export const financeApi = {
  async read(role: Role) {
    await wait(350);
    return financeSnapshot(role);
  },
  async create(input: Parameters<typeof createRequest>[0], role: Role) {
    await wait(300);
    return createRequest(input, role);
  },
  async refund(input: Parameters<typeof requestRefund>[0], role: Role) {
    await wait(300);
    return requestRefund(input, role);
  },
  async gateway(id: string, outcome: Parameters<typeof openMockGateway>[1], role: Role) {
    openMockGateway(id, outcome, role);
  },
  async recheck(id: string, role: Role) {
    requireRole(role);
    const s = getFinance();
    const q = s.requests.find((q) => q.paymentId === id);
    if (!q) throw Error("No linked gateway request");
    openMockGateway(q.id, "Success", role);
  },
};
